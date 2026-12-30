import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StockList from './stock-list'
import { sortStocks, type Stock } from './stock-list-utils'
import { formatSnapshotTime, loadStockPrices } from './stock-list-kis'
import NewsHeadlines from './news-headlines'

const stocks: Stock[] = Array.from({ length: 7 }, (_, i) => ({
  name: '종목' + i, symbol: String(i).padStart(6, '0'), market: i ? 'KOSPI' : 'KOSDAQ',
  volume: 60000 + i, priceChangePct: i, currentPrice: 10000 + i, tradingValue: 660000001, marketCap: 1300,
}))
const missing = { ...stocks[0], currentPrice: null, volume: null, priceChangePct: null }

beforeEach(() => { vi.stubGlobal('React', React) })
afterEach(() => { vi.unstubAllGlobals() })

describe('테마 상세의 보조 자료', () => {
  it.each(['change', 'price', 'volume'] as const)('%s 순서 양쪽 모두 시세 없는 종목을 뒤에 둔다', field => {
    for (const order of ['asc', 'desc'] as const) {
      const sorted = sortStocks([missing, ...stocks], field, order)
      expect(sorted.at(-1)).toBe(missing)
      expect(sorted[0]).toBe(order === 'asc' ? stocks[0] : stocks[6])
    }
  })

  it('등락률 상위 5건만 먼저 보여주고 상세 시세의 단위를 구분한다', () => {
    const html = renderToStaticMarkup(<StockList stocks={stocks} />)
    expect(html.match(/<details/g)).toHaveLength(5)
    expect(html).toContain('7개 종목 모두 보기')
    expect(html.indexOf('종목6')).toBeLessThan(html.indexOf('종목5'))
    expect(html).not.toContain('종목0')
    expect(html).toContain('660,000,001원')
    expect(html).toContain('1,300억 원')
    expect(html).toContain('시장 선택')
    expect(formatSnapshotTime(Date.parse('2026-12-30T02:23:00Z'))).toContain('11:23')
  })

  it('시세 일부가 빠져도 나머지는 보존하고 종목 불일치와 비정상 시세는 제외한다', async () => {
    const symbols = Array.from({ length: 25 }, (_, i) => String(i).padStart(6, '0'))
    const quote = (ticker: string) => ({ ticker, currentPrice: 1, previousClose: 1, changeRate: 0, volume: 0, timestamp: 1 })
    const read = vi.fn().mockResolvedValueOnce(Response.json({ success: true, prices: {
      [symbols[0]]: quote(symbols[0]), [symbols[1]]: quote('other'), [symbols[2]]: { ...quote(symbols[2]), currentPrice: 0 },
      [symbols[14]]: quote(symbols[14]),
    } })).mockRejectedValueOnce(new Error('upstream failed'))
      .mockResolvedValueOnce(Response.json({ success: true, prices: { [symbols[23]]: quote(symbols[23]) } }))
    vi.stubGlobal('fetch', read)
    const prices = await loadStockPrices(symbols, new AbortController().signal)
    expect([...prices.keys()].sort()).toEqual([symbols[0], symbols[23]])
    expect(read).toHaveBeenCalledTimes(3)
    expect(read.mock.calls.map(args => args[0].split(',').length)).toEqual([10, 10, 5])
    const cancelled = new AbortController()
    cancelled.abort()
    expect((await loadStockPrices(symbols, cancelled.signal)).size).toBe(0)
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('중복·무효 기사와 빈 뉴스 섹션을 숨긴다', () => {
    const article = { title: '산업 소식', link: 'https://example.com/', source: '통신', pubDate: '2026-12-28' }
    const invalid = [{ ...article, title: '오류', link: '' }, { ...article, title: '무효', pubDate: 'bad' }]
    const html = renderToStaticMarkup(<NewsHeadlines articles={[...invalid, article, { ...article, title: '<b>산업 소식</b>' }]} />)
    expect(html.match(/<a /g)).toHaveLength(1)
    expect(html).not.toMatch(/오류|무효/)
    expect(renderToStaticMarkup(<NewsHeadlines articles={invalid} />)).toBe('')
  })
})
