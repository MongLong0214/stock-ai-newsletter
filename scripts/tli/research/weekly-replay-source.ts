import { z } from 'zod'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { formatKSTDateFromTimestamp } from '@/lib/tli/date-utils'
import { getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { buildConfirmatoryFeatureVector, CONFIRMATORY_FEATURE_NAMES } from '@/lib/tli/features/build-confirmatory-features'
import { REPLAY_KEYWORD_EPOCH, retryRead, type ScientificReplay } from '@/scripts/tli/learn/load-scientific-study'
import { supabaseAdmin } from '@/scripts/tli/shared/supabase-admin'
import type { PathPanel, WeeklyPath } from './evaluate-weekly-paths'

const runSchema = z.object({
  id: z.string(), keyword_group_hash: z.string().nullable(),
  completed_at: z.iso.datetime({ offset: true }),
  points: z.array(z.object({
    theme_id: z.string(), keyword_epoch: z.number().int(), trading_date: z.iso.date(),
    normalized: z.number().finite().min(0).max(100),
  })),
})

type ObservedRun = z.infer<typeof runSchema>
export type PathReader = (start: string, end: string, asOf: string) => Promise<readonly ObservedRun[]>

const readRuns: PathReader = async (start, end, asOf) => {
  // One immutable response per theme. Never splice overlapping normalized series.
  const rows = await fetchAllRows((from, to) => supabaseAdmin.from('tli_collection_runs')
    .select('id,keyword_group_hash,completed_at,points:tli_interest_observations(theme_id,keyword_epoch,trading_date,normalized)')
    .eq('source', 'naver_datalab').eq('status', 'complete').eq('contract_version', 'tli-interest-v1')
    .eq('request_window_start', start).eq('request_window_end', end)
    .lte('completed_at', asOf).order('completed_at').order('id').range(from, to))
  return runSchema.array().parse(rows)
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

export async function loadWeeklyPanel(replay: ScientificReplay, read: PathReader = readRuns) {
  const { featureInputs, dataset: { rows, manifest } } = replay.study
  const asOf = manifest.as_of_cutoff
  const outcomes = new Map<string, Map<string, WeeklyPath | null>>()
  const today = formatKSTDateFromTimestamp(asOf)!
  for (const o of replay.schedule) {
    const days = getKoreanTradingDateWindow({ baseDate: o.originDate, startOffset: 1, endOffset: 20 })
    if (today <= days[19]) continue
    const runs = await retryRead(() => read(days[0], days[19], asOf), 'weekly outcome ' + o.originDate)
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
