/** Current registry inventory. Not historical training data or a forecast approval. */
import { z } from 'zod'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { hasObservedBoundaries, isAuditedHistory, isClosedBefore } from '@/lib/tli/analog/completed-episode'
import { formatKSTDateFromTimestamp } from '@/lib/tli/date-utils'
import { retryRead } from '@/scripts/tli/learn/load-scientific-study'
import { supabaseAdmin } from '@/scripts/tli/shared/supabase-admin'

const boundary = z.enum(['observed', 'inferred-v1', 'imported'])
const label = z.object({
  episode_id: z.string().min(1), theme_id: z.string().min(1),
  source_data_cutoff: z.iso.date(), is_completed: z.boolean(), peak_date: z.iso.date().nullable(),
  boundary_source: boundary, is_promotion_eligible: z.boolean(),
})
const episode = z.object({
  id: z.string().min(1), theme_id: z.string().min(1), is_active: z.boolean(),
  episode_start: z.iso.date(), episode_end: z.iso.date().nullable(), primary_peak_date: z.iso.date().nullable(),
  boundary_source_start: boundary, boundary_source_end: boundary.nullable(),
  // PostgREST can return an object or a one-element array for a unique FK.
  outcome: z.union([label.nullable(), z.array(label).max(1).transform(list => list[0] ?? null)]),
})

export function summarizeEpisodes(input: unknown, cutoff: string) {
  z.iso.date().parse(cutoff)
  const rows = episode.array().min(1).parse(input)
  if (new Set(rows.map(r => r.id)).size !== rows.length) throw new Error('duplicate episode in weekly inventory')
  const closed = rows.filter(r => !r.is_active && r.episode_end && r.episode_start < r.episode_end && r.episode_end < cutoff)
  const observed = closed.filter(hasObservedBoundaries)
  const supported = observed.filter(r => isClosedBefore(r, r.outcome, cutoff) && r.outcome?.boundary_source === 'observed')
  const audited = supported.filter(r => isAuditedHistory(r, r.outcome, cutoff))
  const excluded = {
    unlabeled: 0, unfinished: 0, inferred: 0, peakMissing: 0, peakMismatch: 0, unavailable: 0, other: 0,
  }
  const accepted = new Set(supported.map(r => r.id))
  for (const r of observed) {
    if (accepted.has(r.id)) continue
    const y = r.outcome
    if (!y) excluded.unlabeled++
    else if (y.episode_id !== r.id || y.theme_id !== r.theme_id) excluded.other++
    else if (!y.is_completed) excluded.unfinished++
    else if (y.boundary_source !== 'observed') excluded.inferred++
    else if (!y.peak_date || !r.primary_peak_date) excluded.peakMissing++
    else if (y.peak_date !== r.primary_peak_date || y.peak_date < r.episode_start || y.peak_date > r.episode_end!) {
      excluded.peakMismatch++
    } else if (y.source_data_cutoff < r.episode_end! || y.source_data_cutoff >= cutoff) excluded.unavailable++
    else excluded.other++
  }
  return {
    excluded, cutoff, minimumCompleted: 50, closed: closed.length, observed: observed.length,
    supported: supported.length, distinctThemes: new Set(supported.map(r => r.theme_id)).size,
    audited: audited.length,
  }
}

export type EpisodeCoverage = ReturnType<typeof summarizeEpisodes>

/** Fetch parents and labels together to avoid mixing rows across the daily registry refresh. */
export async function loadEpisodeCoverage(asOf: string) {
  const cutoff = formatKSTDateFromTimestamp(asOf)
  if (!cutoff) throw new Error('invalid episode inventory cutoff')
  const rows = await retryRead(() => fetchAllRows((from, to) => supabaseAdmin.from('episode_registry_v1')
    .select('id,theme_id,is_active,episode_start,episode_end,primary_peak_date,boundary_source_start,boundary_source_end,outcome:label_table_v1(episode_id,theme_id,source_data_cutoff,is_completed,peak_date,boundary_source,is_promotion_eligible)')
    .order('id').range(from, to)), 'episode inventory')
  return summarizeEpisodes(rows, cutoff)
}
