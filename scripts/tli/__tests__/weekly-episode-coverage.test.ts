import { describe, expect, it } from 'vitest'
import { summarizeEpisodes } from '../research/weekly-episode-coverage'

const cutoff = '2026-12-30'
const sample = (id: string, theme = id, audit = false) => ({
  id, theme_id: theme, is_active: false,
  episode_start: '2026-11-01', episode_end: '2026-12-01', primary_peak_date: '2026-11-22',
  boundary_source_start: 'observed', boundary_source_end: 'observed',
  outcome: {
    episode_id: id, theme_id: theme, source_data_cutoff: '2026-12-02',
    is_completed: true, peak_date: '2026-11-22', boundary_source: 'observed', is_promotion_eligible: audit,
  },
})

describe('weekly historical inventory', () => {
  it('separates closed, observed, evidenced, distinct and audited counts', () => {
    const second = sample('2', '1')
    expect(summarizeEpisodes([
      sample('1', '1', true), { ...second, outcome: [second.outcome] }, sample('3'),
      { ...sample('4'), boundary_source_start: 'inferred-v1' },
      { ...sample('5'), boundary_source_end: 'imported' },
      { ...sample('6'), outcome: null }, { ...sample('7'), outcome: [] },
      { ...sample('8'), is_active: true }, { ...sample('9'), episode_end: cutoff },
      { ...sample('10'), episode_end: null }, { ...sample('11'), episode_end: '2026-11-01' },
    ], cutoff)).toEqual({
      excluded: { unlabeled: 2, unfinished: 0, inferred: 0, peakMissing: 0, peakMismatch: 0, unavailable: 0, other: 0 },
      cutoff, minimumCompleted: 50, closed: 7, observed: 5, supported: 3, distinctThemes: 2, audited: 1,
    })
  })

  it.each([
    { episode_id: 'different' }, { theme_id: 'different' }, { is_completed: false },
    { source_data_cutoff: cutoff }, { source_data_cutoff: '2026-11-30' },
    { peak_date: '2026-11-21' }, { boundary_source: 'inferred-v1' },
  ])('does not count mislabeled or unavailable history %j', delta => {
    const row = sample('1', '1', true)
    expect(summarizeEpisodes([{ ...row, outcome: { ...row.outcome, ...delta } }], cutoff))
      .toMatchObject({ observed: 1, supported: 0, audited: 0 })
  })

  it('reports one primary reason per observed exclusion, only in the aggregate', () => {
    const data = [
      { is_completed: false, peak_date: null }, { boundary_source: 'imported' }, { peak_date: null },
      { peak_date: '2026-11-01' }, { source_data_cutoff: cutoff }, { episode_id: 'other' },
    ].map((delta, i) => {
      const row = sample(String(i))
      return { ...row, outcome: { ...row.outcome, ...delta } }
    })
    const report = summarizeEpisodes([...data, { ...sample('empty'), outcome: [] }], cutoff)
    expect(report.excluded).toEqual({
      unlabeled: 1, unfinished: 1, inferred: 1, peakMissing: 1, peakMismatch: 1, unavailable: 1, other: 1,
    })
    expect(Object.values(report.excluded).reduce((a, b) => a + b)).toBe(report.observed - report.supported)
  })

  it('rejects ambiguous or missing inventories', () => {
    const row = sample('1')
    expect(() => summarizeEpisodes([], cutoff)).toThrow()
    expect(() => summarizeEpisodes([row, row], cutoff)).toThrow('duplicate episode')
    expect(() => summarizeEpisodes([{ ...row, outcome: [row.outcome, row.outcome] }], cutoff)).toThrow()
  })
})
