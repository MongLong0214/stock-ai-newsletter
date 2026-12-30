'use client'

import { useEffect, useMemo, useState } from 'react'
import type { ThemeStockItem } from '@/lib/tli/types'

export interface KISPriceSnapshot {
  ticker: string
  currentPrice: number
  previousClose: number
  changeRate: number
  volume: number
  openPrice?: number | null
  highPrice?: number | null
  lowPrice?: number | null
  week52High?: number | null
  week52Low?: number | null
  tradingValue?: number | null
  marketCap?: number | null
  per?: number | null
  pbr?: number | null
  eps?: number | null
  bps?: number | null
  sharesOutstanding?: number | null
  timestamp: number
}

interface StockPriceAPIResponse {
  success: boolean
  prices?: Record<string, KISPriceSnapshot>
}

function isKISPriceSnapshot(data: unknown): data is KISPriceSnapshot {
  if (!data || typeof data !== 'object') return false
  const snapshot = data as Record<string, unknown>
  return (
    typeof snapshot.ticker === 'string'
    && typeof snapshot.currentPrice === 'number' && Number.isFinite(snapshot.currentPrice) && snapshot.currentPrice > 0
    && typeof snapshot.previousClose === 'number' && Number.isFinite(snapshot.previousClose)
    && typeof snapshot.changeRate === 'number' && Number.isFinite(snapshot.changeRate)
    && typeof snapshot.volume === 'number' && Number.isFinite(snapshot.volume) && snapshot.volume >= 0
    && typeof snapshot.timestamp === 'number' && snapshot.timestamp > 0 && Number.isFinite(new Date(snapshot.timestamp).getTime())
  )
}

export function formatSnapshotTime(timestamp?: number | null) {
  if (!timestamp || !Number.isFinite(new Date(timestamp).getTime())) return '시간 정보 없음'

  return new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Seoul',
  }).format(new Date(timestamp))
}

// Ten symbols per request. Keep partial successes and avoid a burst of requests on large themes.
export async function loadStockPrices(symbols: string[], signal: AbortSignal) {
  const prices = new Map<string, KISPriceSnapshot>()
  let cursor = 0
  async function read() {
    while (!signal.aborted && cursor < symbols.length) {
      const chunk = symbols.slice(cursor, cursor + 10)
      cursor += 10
      try {
        const response = await fetch('/api/stock/price?tickers=' + chunk.join(','), { signal })
        if (!response.ok) continue
        const data: StockPriceAPIResponse = await response.json()
        if (!data.success || !data.prices) continue
        for (const symbol of chunk) {
          const quote = data.prices[symbol]
          if (isKISPriceSnapshot(quote) && quote.ticker === symbol) prices.set(symbol, quote)
        }
      } catch {
        // The stored prices on this page remain visible for this batch.
        if (signal.aborted) return
      }
    }
  }
  await Promise.all([read(), read()])
  return prices
}

export function useKisStockSnapshots(stocks: Array<Pick<ThemeStockItem, 'symbol'>>) {
  const [liveSnapshots, setLiveSnapshots] = useState<Map<string, KISPriceSnapshot>>(new Map())
  const [liveStatus, setLiveStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const symbolsKey = useMemo(
    () => stocks.map((stock) => stock.symbol).filter(Boolean).join(','),
    [stocks],
  )
  const stableSymbols = useMemo(() => (symbolsKey ? symbolsKey.split(',') : []), [symbolsKey])

  useEffect(() => {
    if (stableSymbols.length === 0) {
      setLiveSnapshots(new Map())
      setLiveStatus('idle')
      return
    }

    const controller = new AbortController()
    let active = true

    setLiveSnapshots(new Map())
    setLiveStatus('loading')
    void loadStockPrices(stableSymbols, controller.signal).then(prices => {
      if (!active) return
      setLiveSnapshots(prices)
      setLiveStatus(prices.size ? 'success' : 'error')
    })

    return () => {
      active = false
      controller.abort()
    }
  }, [stableSymbols])

  return { liveSnapshots, liveStatus }
}
