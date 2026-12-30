import { describe, expect, it, vi } from 'vitest'
import { addKoreanTradingDays, getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { buildScientificM1Fixture } from '../learn/__tests__/offline-eval-scientific-m1-fixture'
import type { ScientificReplay } from '../learn/load-scientific-study'
import type { runScientificM1OfflineEvaluation } from '../learn/run-scientific-m1-eval'
import { replayWeeklyPaths } from '../research/evaluate-weekly-paths'
import { evaluateWeeklyReplay, weeklyFloor, weeklySummary } from '../research/weekly-evaluation'
import { supabaseAdmin } from '../shared/supabase-admin'
import { indexWeeklyOutcomes, loadWeeklyPanel, readWeeklyRuns } from '../research/weekly-replay-source'

function synthetic(n = 18) {
  const origins = Array.from({ length: n }, (_, i) => {
    const originDate = addKoreanTradingDays('2026-01-05', i * 5)
    return { originDate, forecastCutoff: originDate + 'T09:00:00.000Z' }
  })
  const fixture = buildScientificM1Fixture('known_signal', origins, '2026-12-24T09:00:00.000Z')
  const rows = fixture.dataset.rows.map(r => ({
    ...r,
    futureDates: getKoreanTradingDateWindow({ baseDate: r.baseDate, startOffset: 1, endOffset: 5 }),
    finalizedAt: addKoreanTradingDays(r.baseDate, 6) + 'T09:00:00.000Z',
    labelSourceRunCompletedAt: addKoreanTradingDays(r.baseDate, 6) + 'T08:00:00.000Z',
  }))
  const featureInputs = fixture.featureInputs.map((f, index) => {
    const dates = getKoreanTradingDateWindow({ baseDate: f.baseDate, startOffset: -20, endOffset: -1 })
    return {
      ...f,
      interestRun: { ...f.interestRun!, sourceMaxDate: dates[19] },
      interestObservations: f.interestObservations.map((p, j) => ({
        ...p, tradingDate: dates[j], normalized: index % 2 ? j + 1 : 20 - j, rawValue: 0,
      })),
    }
  })
  const schedule = origins.map((o, i) => ({
    ...o, studyId: rows[i * 12].studyOriginManifestId, forecastId: rows[i * 12].forecastOriginManifestId,
    decisions: [{ eligible: true, evaluatedAt: addKoreanTradingDays(o.originDate, 7) + 'T08:00:00.000Z' }],
  }))
  const replay: ScientificReplay = {
    study: { ...fixture, dataset: { ...fixture.dataset, rows }, featureInputs }, schedule,
    researchLock: {
      studyContractId: fixture.dataset.manifest.study_contract_id,
      studyContractSha256: fixture.dataset.manifest.study_contract_sha256, studyOriginScheduleSha256: 'a'.repeat(64),
    },
  }
  const read = async (start: string, end: string) => {
    const days = getKoreanTradingDateWindow({ baseDate: end, startOffset: -19, endOffset: 0 })
    const o = addKoreanTradingDays(start, -1)
    return featureInputs.filter(f => f.baseDate === o).map((f, i) => ({
      id: 'run' + i, keyword_group_hash: f.newsObservations[0].queryHash,
      completed_at: addKoreanTradingDays(end, 1) + 'T08:00:00.000Z',
      points: days.map((day, j) => ({
        theme_id: f.themeId, keyword_epoch: 1, trading_date: day, normalized: i % 2 ? j + 1 : 20 - j,
      })).reverse(),
    }))
  }
  return { replay, read }
}

describe('weekly retrospective diagnostics', () => {
  it('runs both diagnostics before formal fitting and keeps the artifact aggregate-only', async () => {
    const { replay, read } = synthetic()
    const input = await loadWeeklyPanel(replay, read)
    expect(input.coverage.usable).toBe(216)
    const fit = vi.fn()
    const result = evaluateWeeklyReplay(replay, input, 'unused', fit)
    expect(fit).not.toHaveBeenCalled()
    expect(result.floor).toMatchObject({ cleanWeeks: 18, testWeeks: 4, testPairs: 48, positives: 24 })
    expect(result.model.status).toBe('collecting')
    expect(result.patterns?.d20?.matched).toBeCloseTo(1)
    expect(result.patterns?.d20?.delta).toBeGreaterThan(0)
    expect(result.patterns?.weeks[8].scored).toBe(0)
    expect(result.patterns?.weeks[9].scored).toBe(12)
    const summary = weeklySummary({ ...result, episodes: {
      cutoff: '2026-12-24', minimumCompleted: 50, closed: 25, observed: 20, supported: 17, distinctThemes: 14, audited: 3,
    } })
    expect(summary).toContain('4/13')
    expect(summary).toContain('정점 근거 일치 17건(14개 테마)')
    expect(summary).toContain('감사 통과 3건')
    expect(summary).toContain('사용 가능 216건')
    expect(JSON.stringify(result)).not.toMatch(/themeId|prediction|featureInputs|newsObservations|labelSourceRunId/)
    expect(weeklySummary({ purpose: 'cycle_protected' })).toContain('건너뛰었습니다')
  })

  it('keeps outcomes known after cutoff out of candidate selection and rejects invalid windows', async () => {
    const { replay, read } = synthetic()
    const { panel } = await loadWeeklyPanel(replay, read)
    const delayed = { ...panel, samples: panel.samples.map(s => ({
      ...s, path: { ...s.path!, availableAt: '2026-12-23T09:00:00Z' },
    })) }
    expect(replayWeeklyPaths(delayed).peakWithin2).toBeNull()
    const bad = { ...panel, samples: panel.samples.map(s => ({ ...s, path: { ...s.path!, dates: s.dates } })) }
    expect(() => replayWeeklyPaths(bad)).toThrow('T+1..20')
  })

  it('reads only frozen groups in bounded batches and reattaches points to their original runs', async () => {
    const hashes = Array.from({ length: 51 }, (_, i) => 'hash' + i)
    const days = getKoreanTradingDateWindow({ baseDate: '2026-01-05', startOffset: 1, endOffset: 20 })
    const asOf = '2026-12-24T09:00:00.000Z'
    const requested: string[][] = []
    const source = vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      let batch: string[] = []
      return {
        select(columns: string) { expect(columns).not.toContain('('); return this },
        eq() { return this }, gte() { return this }, lte() { return this }, order() { return this },
        in(key: string, ids: string[]) {
          expect(key).toBe(table === 'tli_collection_runs' ? 'keyword_group_hash' : 'collection_run_id')
          batch = ids
          requested.push(ids)
          return this
        },
        async range() {
          return { error: null, data: table === 'tli_collection_runs'
            ? batch.map(hash => ({ keyword_group_hash: hash, id: 'run-' + hash, completed_at: asOf }))
            : [...batch].reverse().flatMap(id => days.map(day => ({
              collection_run_id: id, theme_id: 'theme-' + id, trading_date: day, keyword_epoch: 1, normalized: 12,
            }))) }
        },
      } as unknown as ReturnType<typeof supabaseAdmin.from>
    })
    try {
      expect(await readWeeklyRuns(days[0], days[19], asOf, [])).toHaveLength(0)
      expect(source).not.toHaveBeenCalled()
      const rows = await readWeeklyRuns(days[0], days[19], asOf, [...hashes, hashes[0]])
      expect(requested.map(r => r.length)).toEqual([48, 3, 40, 11])
      expect(rows).toHaveLength(51)
      for (const row of rows) {
        expect(row.points).toHaveLength(20)
        expect(row.points.every(p => p.theme_id === 'theme-' + row.id)).toBe(true)
      }
      expect(indexWeeklyOutcomes(rows, days, asOf).size).toBe(51)
    } finally {
      source.mockRestore()
    }
  })

  it('does not reconstruct gaps or change the keyword epoch by looking for a better response', async () => {
    const { read } = synthetic()
    const days = getKoreanTradingDateWindow({ baseDate: '2026-01-05', startOffset: 1, endOffset: 20 })
    const [r] = await read(days[0], days[19])
    const asOf = '2026-12-31T09:00:00.000Z'
    const key = r.points[0].theme_id + '|' + r.keyword_group_hash
    expect(indexWeeklyOutcomes([r], days, asOf).get(key)?.dates).toEqual(days)
    expect(indexWeeklyOutcomes([{ ...r, points: r.points.slice(1) }, r], days, asOf).get(key)).toBeNull()
    const changed = { ...r, points: r.points.map(p => ({ ...p, keyword_epoch: 2 })) }
    expect(indexWeeklyOutcomes([changed], days, asOf).get(key)).toBeNull()
    expect(indexWeeklyOutcomes([r], days, '2026-01-05T09:00:00Z').size).toBe(0)
  })

  it('invokes the offline evaluator once after all floors and rejects a mismatched result', async () => {
    const { replay, read } = synthetic(27)
    const { panel, ...counts } = await loadWeeklyPanel(replay, read)
    const expanded = {
      ...panel,
      samples: panel.samples.flatMap(s => Array.from({ length: 6 }, (_, i) => ({
        ...s, path: null, themeId: s.themeId + '-' + i,
      }))),
    }
    expect(weeklyFloor({ ...expanded, samples: expanded.samples.map(s => ({ ...s, label: false })) }).reasons)
      .toEqual(['test_positives'])
    expect(weeklyFloor(expanded)).toMatchObject({ testWeeks: 13, testPairs: 936, reasons: [] })
    const run = vi.fn(() => ({
      report: {
        predictions: expanded.samples.slice(-936).map(s => ({ y: s.label, probability: 0.5 })),
        outerFoldCount: 13, parityGoldenSha256: 'a'.repeat(64),
        pairedInference: { delta_brier: { point: 0, upper_99: 0.01, positive_skill: false }, power: { planned_origins: null } },
      },
    }) as unknown as ReturnType<typeof runScientificM1OfflineEvaluation>)
    const report = evaluateWeeklyReplay(replay, { ...counts, panel: expanded }, 'unused', run)
    expect(report.model).toMatchObject({ status: 'evaluated', folds: 13, pairs: 936, positiveSkill: false })
    expect(run).toHaveBeenCalledTimes(1)
    expect(weeklySummary(report)).toContain('검정력 기준 미달')
    const partial = { ...expanded, samples: expanded.samples.slice(0, -1) }
    expect(() => evaluateWeeklyReplay(replay, { ...counts, panel: partial }, 'unused', run)).toThrow('sample mismatch')
  })
})
