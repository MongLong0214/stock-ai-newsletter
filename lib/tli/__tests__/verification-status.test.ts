import { describe, expect, it } from 'vitest'
import { summarizeVerification } from '../verification-status'

const origins = [
  { forecast_origin_manifest_id: 'new', origin_date: '2026-12-28', verdict: 'eligible', matured: false },
  { forecast_origin_manifest_id: 'bad', origin_date: '2026-12-21', verdict: 'ineligible', matured: true },
  { forecast_origin_manifest_id: 'old', origin_date: '2026-12-14', verdict: 'eligible', matured: true },
]
const final = { theme_id: 'a', forecast_origin_manifest_id: 'old', base_date: '2026-12-14' }

describe('전망 검증 현황', () => {
  it('확정·적격 주만 1회 집계하며 다른 날짜 및 비활성 테마를 노출하지 않는다', () => {
    const result = summarizeVerification(['a', 'b', 'c', 'd'], origins, [
      { theme_id: 'a', input_status: 'usable', abstain_reason: null },
      { theme_id: 'b', input_status: 'abstain', abstain_reason: 'interest_run_unavailable' },
      { theme_id: 'c', input_status: 'abstain', abstain_reason: 'news_observations_incomplete' },
    ], [
      final, final, { ...final, theme_id: 'retired' }, { ...final, theme_id: 'b', base_date: '2026-12-15' },
      { theme_id: 'a', forecast_origin_manifest_id: 'new', base_date: '2026-12-28' },
      { theme_id: 'b', forecast_origin_manifest_id: 'bad', base_date: '2026-12-21' },
    ])
    expect(result).toEqual({
      latestDate: '2026-12-28', latestEligible: true, matureWeeks: 1, pendingWeeks: 1,
      themes: {
        a: { completeWeeks: 1, input: 'usable' },
        b: { completeWeeks: 0, input: 'interest' },
        c: { completeWeeks: 0, input: 'news' },
        d: { completeWeeks: 0, input: 'absent' },
      },
    })
  })

  it('판정 값이 없을 때는 0으로 보이지 않고 중복 주를 거부한다', () => {
    expect(summarizeVerification(['a'], [], [], [])).toBeNull()
    expect(() => summarizeVerification(['a'], [origins[0], origins[0]], [], [])).toThrow('Duplicate study week')
  })
})
