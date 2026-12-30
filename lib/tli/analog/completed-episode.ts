import { isCalendarDay } from '@/lib/tli/date-utils'
import type { EpisodeRegistryV1, LabelTableV1 } from './types'

type Episode = Pick<EpisodeRegistryV1, 'id' | 'theme_id' | 'is_active' | 'episode_start' | 'episode_end' | 'primary_peak_date'>
type Label = Pick<LabelTableV1, 'episode_id' | 'theme_id' | 'is_completed' | 'source_data_cutoff' | 'peak_date'>

export type ObservedEpisode = Episode & Pick<EpisodeRegistryV1, 'boundary_source_start' | 'boundary_source_end'>
export type AuditedLabel = Label & Pick<LabelTableV1, 'boundary_source' | 'is_promotion_eligible'>

/** An outcome must already be known before the query. This is necessary, never sufficient for release. */
export function isClosedBefore(episode: Episode, label: Label | null | undefined, cutoff: string) {
  const { episode_start: start, episode_end: end, primary_peak_date: peak } = episode
  return episode.is_active === false && isCalendarDay(cutoff)
    && isCalendarDay(start) && !!end && isCalendarDay(end) && start < end && end < cutoff
    && !!peak && isCalendarDay(peak) && peak >= start && peak <= end
    && label?.is_completed === true && label.episode_id === episode.id && label.theme_id === episode.theme_id
    && label.peak_date === peak && isCalendarDay(label.source_data_cutoff)
    && label.source_data_cutoff >= end && label.source_data_cutoff < cutoff
}

export function hasObservedBoundaries(episode: ObservedEpisode) {
  return episode.boundary_source_start === 'observed' && episode.boundary_source_end === 'observed'
}

export function isAuditedHistory(episode: ObservedEpisode, label: AuditedLabel | null | undefined, cutoff: string) {
  return hasObservedBoundaries(episode) && label?.boundary_source === 'observed'
    && label.is_promotion_eligible === true && isClosedBefore(episode, label, cutoff)
}
