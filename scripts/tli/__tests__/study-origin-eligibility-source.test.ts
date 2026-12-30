import { describe, expect, it, vi } from 'vitest'

const from = vi.hoisted(() => vi.fn())
vi.mock('@/scripts/tli/shared/supabase-admin', () => ({ supabaseAdmin: { from } }))

import { filterEligibleStudyOriginBindings, loadEligibleStudyOriginBindings } from '../origins/study-origin-eligibility-source'

const bindings = [
  { study_origin_manifest_id: 'study-origin-1', forecast_origin_manifest_id: 'forecast-1' },
  { study_origin_manifest_id: 'study-origin-2', forecast_origin_manifest_id: 'forecast-2' },
  { study_origin_manifest_id: 'study-origin-3', forecast_origin_manifest_id: 'forecast-3' },
]

describe('filterEligibleStudyOriginBindings', () => {
  it('eligible만 통과시키고 ineligible 및 판정 없는 origin은 제외한다', () => {
    const warn = vi.fn()
    const result = filterEligibleStudyOriginBindings(bindings, [
      { study_origin_manifest_id: 'study-origin-1', verdict: 'eligible', matured: true, evaluated_at: '2026-12-01T09:00:00.000Z' },
      { study_origin_manifest_id: 'study-origin-2', verdict: 'ineligible', matured: true, evaluated_at: '2026-12-01T09:00:00.000Z' },
    ], warn)

    expect(result).toEqual([bindings[0]])
    expect(warn).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('study-origin-3'))
  })

  it('uses all pages and the latest verdict per origin at the cutoff, before filtering by maturity', async () => {
    const ids = [1, 2, 3].map(i => `11111111-1111-4111-8111-00000000000${i}`)
    const studyOrigins = bindings.map((binding, i) => ({ ...binding, study_origin_manifest_id: ids[i] }))
    const cutoff = '2026-12-01T09:00:00.000Z'
    const row = (i: number) => ({
      study_origin_manifest_id: ids[i], verdict: 'eligible', matured: true, evaluated_at: cutoff,
    })
    const source = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      range: vi.fn()
        .mockResolvedValueOnce({
          data: [{ ...row(0), verdict: 'ineligible' }, ...Array.from({ length: 999 }, () => row(0))],
          error: null,
        })
        .mockResolvedValueOnce({
          data: [row(0), { ...row(1), matured: false }, row(1), row(2)], error: null,
        }),
    }
    from.mockReturnValueOnce(source).mockReturnValueOnce(source)
    const options = { loadBindings: async () => studyOrigins, retrospectiveAsOf: cutoff }
    expect(await loadEligibleStudyOriginBindings('study', options)).toEqual([studyOrigins[2]])
    expect(from).toHaveBeenCalledWith('tli_study_origin_eligibility')
    expect(source.eq.mock.calls).toEqual(Array(2).fill(['rule_version', 'origin-eligibility-v2']))
    expect(source.lte).toHaveBeenCalledWith('evaluated_at', cutoff)
    expect(source.order.mock.calls.slice(0, 3)).toEqual([
      ['study_origin_manifest_id'], ['evaluated_at', { ascending: false }], ['id', { ascending: false }],
    ])
    expect(source.range.mock.calls).toEqual([[0, 999], [1000, 1999]])
  })

  it('학습은 cutoff까지 성숙 판정된 주만 포함하고 실시간 입력은 성숙 전에도 유지한다', async () => {
    const deps = {
      loadBindings: async () => bindings,
      loadLatestEligibility: async () => bindings.map((binding, i) => ({
        study_origin_manifest_id: binding.study_origin_manifest_id, verdict: 'eligible' as const,
        matured: i !== 1, evaluated_at: i === 2 ? '2026-12-01T09:00:00.001Z' : '2026-12-01T09:00:00.000Z',
      })),
    }
    expect(await loadEligibleStudyOriginBindings('study', deps)).toEqual(bindings)
    expect(await loadEligibleStudyOriginBindings('study', {
      ...deps, retrospectiveAsOf: '2026-12-01T09:00:00.000Z',
    })).toEqual([bindings[0]])
    await expect(loadEligibleStudyOriginBindings('study', { ...deps, retrospectiveAsOf: 'bad' })).rejects.toThrow(/cutoff/)
  })
})
