import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from }, isSupabasePlaceholder: false }))
vi.mock('@/lib/tli/date-utils', () => ({ getKSTDateString: () => '2026-12-30' }))

import { GET } from './route'
import { GET as getCatalog } from './catalog/route'

const a = 'aaaa0000-0000-4000-8000-000000000001'
const b = 'bbbb0000-0000-4000-8000-000000000002'
const c = 'cccc0000-0000-4000-8000-000000000003'
const query = (ids: string[]) => GET(new Request('https://example.com/api/tli/compare?ids=' + ids.join(',')))
const themes = [b, a, c].map(id => ({ id, name: id[0], name_en: null }))
const ordered = vi.fn()
const ranged = vi.fn()
const filter = vi.fn()
const select = vi.fn()
let scoreRow: Record<string, unknown>
const size = 1000

beforeEach(() => {
  vi.clearAllMocks()
  scoreRow = { score: 0, raw_score: 0 }
  from.mockImplementation((table: string) => {
    const data = table === 'themes' ? themes : table === 'lifecycle_scores'
      ? [{ theme_id: b, calculated_at: '2026-11-28', score: 50 },
        { theme_id: a, calculated_at: '2026-11-29', score: 12 },
        { theme_id: a, calculated_at: '2026-12-29', stage: 'Peak',
          interest_score: 0, news_momentum: 0, volatility_score: 0, activity_score: 0,
          weights: { interest: .4, news: .3, volatility: .2, activity: .1 }, raw: { private: true }, ...scoreRow,
        }]
      : [
        ...Array.from({ length: size }, (_, i) => ({ theme_id: a, symbol: String(i), name: String(i) })),
        { theme_id: b, symbol: '0', name: '0' }, { theme_id: b, symbol: '1', name: '1' },
        { theme_id: c, symbol: '0', name: '0' },
      ]
    const builder = {
      data, error: null, select: (fields: string) => { select(table, fields); return builder }, in: () => builder,
      eq: (key: string, value: unknown) => { filter(table, key, value); return builder },
      gte: (key: string, value: string) => { filter(table, key, value); return builder },
      lte: (key: string, value: string) => { filter(table, key, value); return builder },
      order: (key: string) => { ordered(table, key); return builder },
      range: (lo: number, hi: number) => {
        ranged(table, lo, hi)
        return Promise.resolve({ data: data.slice(lo, hi + 1), error: null })
      },
    }
    return builder
  })
})

describe('테마 비교 공개 API', () => {
  it('중복 UUID, 잘못된 형식, 5개 초과는 DB 조회 전에 검사한다', async () => {
    for (const ids of [[], [a, a.toUpperCase()], [a, 'invalid'], [a, b, c, ...[a, b, c].map(id => id.replace('0000', '1111'))]]) {
      expect((await query(ids)).status).toBe(400)
    }
    expect(from).not.toHaveBeenCalled()
  })

  it('선택 순서와 30일 범위를 유지하고 미관측, 0점, 둘 이상과 전체 공통을 구분한다', async () => {
    const { data } = await (await query([a.toUpperCase(), c, b, a])).json()
    expect(data.themes.map((t: { id: string }) => t.id)).toEqual([a, c, b])
    expect(data.themes[0]).toMatchObject({ asOf: '2026-12-29', score: 0, history: [{ date: '2026-12-29', score: 0 }] })
    expect(data.themes[1]).toMatchObject({ asOf: null, score: null, stage: null, history: [] })
    expect(data.themes[0].factors).toEqual({ interest: 0, news: 0, volatility: 0, activity: 0 })
    expect(data.themes[0].prior).toEqual([{ date: '2026-11-29', score: 12 }])
    expect(data.themes[2]).toMatchObject({ asOf: null, history: [], score: null })
    expect(JSON.stringify(data)).not.toContain('private')
    expect(data.overlappingStocks).toHaveLength(2)
    expect(data.commonStocks).toEqual([{ symbol: '0', name: '0' }])
    expect(data.pairwiseSimilarity).toHaveLength(3)
    expect(data.pairwiseSimilarity.every((p: { similarity: unknown }) => p.similarity === null)).toBe(true)
    expect(filter).toHaveBeenCalledWith('themes', 'is_active', true)
    expect(filter).toHaveBeenCalledWith('lifecycle_scores', 'calculated_at', '2026-11-28')
    expect(filter).toHaveBeenCalledWith('lifecycle_scores', 'calculated_at', '2026-12-30')
    expect(from).not.toHaveBeenCalledWith('theme_comparison_runs_v2')
  })

  it('보정 전 점수로 기여도를 검산하고 순위에는 보정된 점수만 사용한다', async () => {
    scoreRow = { score: 47, raw_score: 52, interest_score: .5, news_momentum: .8, activity_score: .8 }
    const { data } = await (await query([a, b])).json()
    expect(select).toHaveBeenCalledWith('lifecycle_scores', expect.stringContaining('raw_score'))
    expect(data.themes[0]).toMatchObject({
      score: 47, history: [{ date: '2026-12-29', score: 47 }],
      factors: { interest: 20, news: 24, volatility: 0, activity: 8 }, adjustment: -5,
    })
    expect(data.themes[0]).not.toHaveProperty('raw_score')
    for (const raw_score of [null, 51, undefined, NaN]) {
      scoreRow = { ...scoreRow, raw_score, score: 52 }
      const invalid = await (await query([a, b])).json()
      expect(invalid.data.themes[0]).not.toHaveProperty('factors')
      expect(invalid.data.themes[0]).not.toHaveProperty('adjustment')
    }
  })

  it('카탈로그는 고유 키 정렬로 1,000행 다음 페이지까지 읽는다', async () => {
    const { data } = await (await getCatalog()).json()
    expect(ordered).toHaveBeenCalledWith('theme_stocks', 'id')
    expect(ranged).toHaveBeenCalledWith('theme_stocks', 1000, 1999)
    expect(data.themes[0].symbols).toEqual(['0', '1'])
    expect(data.themes[1].symbols).toHaveLength(size)
  })
})
