'use client'

import { useMemo, useState } from 'react'
import { sortStocks, type SortField, type SortDirection, type Stock } from './stock-list-utils'
import StockListOverview from './stock-list-overview'
import { StockRow } from './stock-list-row'

interface StockListProps {
  stocks: Stock[]
  liveStatus?: 'idle' | 'loading' | 'success' | 'error'
}

export default function StockList({ stocks, liveStatus }: StockListProps) {
  const [market, setMarket] = useState('')
  const [field, setField] = useState<SortField>('change')
  const [order, setOrder] = useState<SortDirection>('desc')
  const [expanded, setExpanded] = useState(false)
  const rows = useMemo(() => sortStocks(market ? stocks.filter(s => s.market === market) : stocks, field, order),
    [stocks, market, field, order])
  return (
    <section className="ta-stocks">
      <StockListOverview
        stocks={stocks} liveStatus={liveStatus} market={market} field={field} order={order}
        onMarket={value => { setMarket(value); setExpanded(false) }}
        onField={value => { setField(value); setOrder(value === 'name' ? 'asc' : 'desc') }}
        onOrder={() => setOrder(order === 'asc' ? 'desc' : 'asc')}
      />
      <div className="ta-rows">
        {(expanded ? rows : rows.slice(0, 5)).map(stock => (
          <StockRow key={stock.symbol} stock={stock} volumeFirst={field === 'volume'} />
        ))}
      </div>
      {rows.length > 5 && (
        <button type="button" className="ta-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '종목 접기' : rows.length + '개 종목 모두 보기'}
        </button>
      )}
    </section>
  )
}
