import { describe, expect, it, vi } from 'vitest'
import { getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { synthetic } from './weekly-replay-fixture'
import type { runScientificM1OfflineEvaluation } from '../learn/run-scientific-m1-eval'
import { replayWeeklyPaths } from '../research/evaluate-weekly-paths'
import { evaluateWeeklyReplay, weeklyFloor, weeklySummary } from '../research/weekly-evaluation'
import { supabaseAdmin } from '../shared/supabase-admin'
import { indexWeeklyOutcomes, loadWeeklyPanel, readWeeklyRuns } from '../research/weekly-replay-source'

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

  it('evaluates the 5-day event even before the query has a 20-day path, never using delayed labels', async () => {
    const { replay, read } = synthetic()
    const { panel } = await loadWeeklyPanel(replay, read)
    const other = panel.origins[14].originDate
    const data = panel.samples.map((s, i) => ({
      ...s, label: Boolean(i % 2), path: s.baseDate >= other ? null : s.path,
    }))
    const rate = replayWeeklyPaths({ ...panel, samples: data }).interest5
    expect(rate).toMatchObject({ n: 48, positives: 24, weeks: 4, improvedWeeks: 4 })
    expect(rate!.matchedBrier).toBeCloseTo((0.5 / 6) ** 2, 10)
    const q = 5 / 11 // Same 12 themes, excluding the query theme from all historical groups.
    const expected = ((5 * q + 0.5) / 6 - 1) ** 2
    expect(rate!.sameDatesBrier).toBeCloseTo(expected, 10)
    expect(rate!.randomFiveBrier).toBeCloseTo(expected + 5 * q * (1 - q) / 36, 10)
    const reversed = data.map(s => s.baseDate >= other ? { ...s, label: !s.label } : s)
    const flipped = replayWeeklyPaths({ ...panel, samples: reversed }).interest5
    expect(flipped!.matchedMean).toBe(rate!.matchedMean)
    expect(flipped!.matchedBrier).toBeGreaterThan(0.8)
    const late = data.map(s => s.baseDate < other ? { ...s, availableAt: '2026-12-23T09:00:00Z' } : s)
    const delayed = replayWeeklyPaths({ ...panel, samples: late })
    expect(delayed.interest5).toBeNull()
    expect(delayed.peakWithin2).not.toBeNull()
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
