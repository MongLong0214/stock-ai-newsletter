import { z } from 'zod'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { formatKSTDateFromTimestamp } from '@/lib/tli/date-utils'
import { getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { buildConfirmatoryFeatureVector, CONFIRMATORY_FEATURE_NAMES } from '@/lib/tli/features/build-confirmatory-features'
import { REPLAY_KEYWORD_EPOCH, retryRead, type ScientificReplay } from '@/scripts/tli/learn/load-scientific-study'
import { supabaseAdmin } from '@/scripts/tli/shared/supabase-admin'
import type { PathPanel, WeeklyPath } from './evaluate-weekly-paths'

const runHead = z.object({
  id: z.string().min(1), keyword_group_hash: z.string().min(1), completed_at: z.iso.datetime({ offset: true }),
})
const point = z.object({
  collection_run_id: z.string().min(1), theme_id: z.string().min(1), keyword_epoch: z.number().int(),
  trading_date: z.iso.date(), normalized: z.number().finite().min(0).max(100),
})
type ObservedRun = z.infer<typeof runHead> & { points: Omit<z.infer<typeof point>, 'collection_run_id'>[] }
export type PathReader = (
  start: string, end: string, asOf: string, hashes: readonly string[],
) => Promise<readonly ObservedRun[]>

/** The same hash stays in one sorted batch. Only the exact, immutable run IDs supply its points. */
export const readWeeklyRuns: PathReader = async (start, end, asOf, hashes) => {
  const runs = new Map<string, ObservedRun>()
  // Bound both URL size and the index scan on source/status/group/date (migration 046).
  const groups = [...new Set(hashes)]
  for (let i = 0; i < groups.length; i += 48) {
    const batch = groups.slice(i, i + 48)
    const rows = await retryRead(() => fetchAllRows((from, to) => supabaseAdmin.from('tli_collection_runs')
      .select('id,keyword_group_hash,completed_at')
      .eq('source', 'naver_datalab').eq('status', 'complete').eq('contract_version', 'tli-interest-v1')
      .in('keyword_group_hash', batch).gte('source_max_date', start).lte('source_max_date', end)
      .eq('request_window_start', start).eq('request_window_end', end)
      .lte('completed_at', asOf).order('completed_at').order('id').range(from, to)), 'weekly runs ' + start)
    for (const row of runHead.array().parse(rows)) {
      if (!batch.includes(row.keyword_group_hash) || runs.has(row.id)) throw new Error('weekly run key mismatch')
      runs.set(row.id, { ...row, points: [] })
    }
  }
  const ids = [...runs.keys()]
  for (let i = 0; i < ids.length; i += 40) {
    const batch = ids.slice(i, i + 40)
    const rows = await retryRead(() => fetchAllRows((from, to) => supabaseAdmin.from('tli_interest_observations')
      .select('collection_run_id,theme_id,keyword_epoch,trading_date,normalized')
      .in('collection_run_id', batch).order('collection_run_id').order('theme_id').order('trading_date')
      .range(from, to)), 'weekly points ' + start)
    for (const { collection_run_id: id, ...p } of point.array().parse(rows)) {
      const run = runs.get(id)
      if (!run || !batch.includes(id)) throw new Error('weekly point key mismatch')
      run.points.push(p)
    }
  }
  return [...runs.values()]
}

export function indexWeeklyOutcomes(rows: readonly ObservedRun[], days: readonly string[], asOf: string) {
  const byKey = new Map<string, WeeklyPath | null>()
  // Freeze the earliest matching response even when it is sparse. No best-of-retries selection.
  for (const run of rows) {
    const theme = run.points[0]?.theme_id
    if (!theme || !run.keyword_group_hash || !(Date.parse(run.completed_at) <= Date.parse(asOf))
      || (formatKSTDateFromTimestamp(run.completed_at) ?? '') < days[19]) continue
    const key = theme + '|' + run.keyword_group_hash
    if (byKey.has(key)) continue
    byKey.set(key, null)
    const ordered = [...run.points].sort((a, b) => a.trading_date.localeCompare(b.trading_date))
    if (ordered.length !== 20 || ordered.some((p, i) =>
      p.theme_id !== theme || p.keyword_epoch !== REPLAY_KEYWORD_EPOCH || p.trading_date !== days[i])) continue
    byKey.set(key, { dates: days, values: ordered.map(p => p.normalized), availableAt: run.completed_at })
  }
  return byKey
}

const phaseSlot = CONFIRMATORY_FEATURE_NAMES.indexOf('babl_phase_signal')

export async function loadWeeklyPanel(replay: ScientificReplay, read: PathReader = readWeeklyRuns) {
  const { featureInputs, dataset: { rows, manifest } } = replay.study
  const asOf = manifest.as_of_cutoff
  const outcomes = new Map<string, Map<string, WeeklyPath | null>>()
  const today = formatKSTDateFromTimestamp(asOf)!
  for (const o of replay.schedule) {
    const days = getKoreanTradingDateWindow({ baseDate: o.originDate, startOffset: 1, endOffset: 20 })
    if (today <= days[19]) continue
    const hashes = featureInputs.filter(f => f.baseDate === o.originDate)
      .flatMap(f => f.newsObservations[0] ? [f.newsObservations[0].queryHash] : [])
    const runs = await read(days[0], days[19], asOf, hashes)
    console.info('20거래일 응답 확인', o.originDate, runs.length + '건')
    outcomes.set(o.originDate, indexWeeklyOutcomes(runs, days, asOf))
  }

  const samples: PathPanel['samples'][number][] = []
  const coverage = { abstain: 0, pending: 0, missing: 0, incomplete: 0, flat: 0, usable: 0 }
  const phases = { missing: 0, rising: 0, cooling: 0, other: 0 }
  for (const [i, f] of featureInputs.entries()) {
    const r = rows[i]
    if (r.themeId !== f.themeId || r.baseDate !== f.baseDate) throw new Error('weekly row order mismatch')
    const snapshot = buildConfirmatoryFeatureVector(f)
    if (snapshot.abstain || !f.interestRun) {
      coverage.abstain++
      continue
    }
    const phase = snapshot.missingFlags[phaseSlot] ? null : f.bablObservation?.phase ?? null
    phases[phase === 'rising' || phase === 'cooling' ? phase : phase == null ? 'missing' : 'other']++
    const points = [...f.interestObservations].sort((a, b) => a.tradingDate.localeCompare(b.tradingDate))
    // Manifest assembly matched both sources to the same frozen keyword group.
    const hashes = new Set(f.newsObservations.map(n => n.queryHash))
    if (hashes.size !== 1) throw new Error('cannot identify frozen keyword group')
    const result = outcomes.get(f.baseDate)?.get(f.themeId + '|' + f.newsObservations[0].queryHash)
    if (!outcomes.has(f.baseDate)) coverage.pending++
    else if (result === undefined) coverage.missing++
    else if (!result) coverage.incomplete++
    else if (new Set(result.values).size === 1) coverage.flat++
    else coverage.usable++
    samples.push({
      themeId: f.themeId, baseDate: f.baseDate, cutoffAt: f.cutoffAt, collectedAt: f.interestRun.completedAt,
      dates: points.map(p => p.tradingDate), rounded: points.map(p => p.rawValue), normalized: points.map(p => p.normalized),
      phase, pastDates: r.pastDates, futureDates: r.futureDates, label: r.yBinary,
      availableAt: r.finalizedAt > r.labelSourceRunCompletedAt ? r.finalizedAt : r.labelSourceRunCompletedAt,
      path: result ?? null,
    })
  }
  const panel: PathPanel = {
    studyContractId: manifest.study_contract_id, studyContractSha256: manifest.study_contract_sha256,
    origins: replay.schedule, samples,
  }
  return { panel, coverage, phases }
}
