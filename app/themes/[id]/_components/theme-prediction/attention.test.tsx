import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttentionBrief } from '@/lib/tli/attention-brief'
import { getThemePrediction } from '../../_apis'
import ThemePrediction from './index'
import { currentTitle, observedChange } from './attention-copy'

const query = vi.hoisted(() => vi.fn())
vi.mock('../../_services/use-get-theme-prediction', () => ({ useGetThemePrediction: query }))

const brief: AttentionBrief = {
  date: '2026-12-29', direction: 'up', changePct: 14.3, recent: 'down', previous: 'up', spike: false, reversal: 'up',
  history: { total: 8, first: '2026-08-03', last: '2026-12-08', up: 1, level: 2, down: 5 },
}
const dates = ['15', '16', '17', '18', '21', '22', '23', '24', '25', '28', '29']
const timeline = dates.map((d, i) => ({ date: '2026-12-' + d, value: i }))
const row = { themeId: 'abc', predictionDate: brief.date, pRise: 0.68, ciLower: 0.58, ciUpper: 0.75, abstain: false }
const render = (attention: AttentionBrief | null = brief) =>
  renderToStaticMarkup(<ThemePrediction themeId="ABC" attention={attention} timeline={timeline} />)

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-30T04:00:00Z'))
  query.mockReturnValue({ data: null })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('검색 관심도 첫 화면', () => {
  it('관측 사실과 겹치지 않는 과거 결과를 확률로 바꾸지 않는다', () => {
    const html = render()
    expect(html).toContain('마지막 날 반등했어요')
    expect(html).toContain('14.3% 증가')
    expect(html).toContain('과거 상승 직후 5거래일')
    expect(html).toContain('8번 중 5번 하락')
    expect(html.match(/<i style=/g)).toHaveLength(10)
    expect(html).not.toMatch(/62.5%|전망|검증 중|대기|매수|매도/)
    expect(render({ ...brief, history: { ...brief.history!, down: 4, up: 2 } })).toContain('방향이 엇갈렸어요')
    expect(render({ ...brief, history: null })).not.toContain('과거')
  })

  it('최근 평균과 당일 반전, 하루 집중, 보합을 구분한다', () => {
    expect(currentTitle({ ...brief, spike: true })).toMatch(/하루/)
    expect(currentTitle({ ...brief, reversal: null })).toMatch(/꺾였어요/)
    expect(currentTitle({ ...brief, reversal: null, recent: 'up' })).toMatch(/이어졌어요/)
    expect(currentTitle({ ...brief, reversal: null, direction: 'level', recent: 'level' })).toMatch(/멈췄어요/)
    expect(currentTitle({ ...brief, reversal: 'down' })).toMatch(/마지막 날 꺾였어요/)
    expect(observedChange(9.99)).toMatch(/10% 미만/)
    expect(observedChange(-10)).toBe('10% 감소')
  })

  it('관측값이 없어도 최신 공개 가능 확률을 우선하고 불확실성을 함께 제공한다', () => {
    query.mockReturnValue({ data: row })
    const html = render(null)
    expect(html).toContain('관심이 커질 가능성이 높아요')
    expect(html).toContain('68%')
    expect(html).toContain('58–75%')
    expect(render()).not.toMatch(/8번 중|14.3%/)
    vi.setSystemTime(new Date('2026-12-30T06:40:01Z'))
    expect(render()).not.toContain('68%')
  })

  it.each([
    { abstain: true }, { themeId: 'other' }, { predictionDate: '2026-12-28' },
    { predictionDate: '2026-12-30' }, { predictionDate: 'bad' }, { ciLower: null },
    { pRise: NaN }, { ciLower: 0.69 }, { ciUpper: 0.62 }, { ciLower: -1 }, { ciUpper: 1.01 },
  ])('다른 테마·시점·보류·잘못된 수치는 숨긴다 %o', patch => {
    query.mockReturnValue({ data: { ...row, ...patch } })
    expect(render()).not.toContain('오를 확률')
    expect(render()).toContain('14.3% 증가')
  })

  it.each([[0.001, 0, 0.15, '1% 미만'], [0.998, 0.8, 1, '99% 초과'], [0.4, 0.29, 0.51, '불확실해요']] as const)(
    '상승 확률의 여집합으로 하락을 단정하지 않는다 (%s)', (pRise, ciLower, ciUpper, expected) => {
      query.mockReturnValue({ data: { ...row, pRise, ciLower, ciUpper } })
      const first = render().split('<details')[0]
      expect(first).not.toMatch(/하락|유지|보합/)
      expect(first).toContain(expected)
    })

  it('로딩, 오류, 데이터 부족을 구분하고 오류 중에도 관측을 보존한다', () => {
    expect(render(null)).toContain('자료가 부족')
    query.mockReturnValue({ isLoading: true })
    expect(render(null)).toContain('aria-busy')
    expect(render()).toContain('14.3% 증가')
    query.mockReturnValue({ isError: true, data: row })
    expect(render()).toContain('다시 시도')
    expect(render()).not.toContain('오를 확률')
  })

  it('공개 원본의 유일한 일치 행만 읽는다', async () => {
    const read = async (source: string, themes: unknown[]) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ success: true, data: { dataSource: source, themes } })))
      return getThemePrediction('ABC')
    }
    expect(await read('none', [row])).toBeNull()
    expect(await read('theme_predictions_v3', [row, row])).toBeNull()
    expect(await read('theme_predictions_v3', [{ ...row, themeId: 'x' }, row])).toEqual(row)
  })
})
