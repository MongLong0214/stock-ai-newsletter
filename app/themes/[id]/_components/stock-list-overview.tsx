import { ArrowDown, ArrowUp } from 'lucide-react'
import { formatSnapshotTime } from './stock-list-kis'
import type { SortDirection, SortField, Stock } from './stock-list-utils'

interface Props {
  stocks: Stock[]
  liveStatus?: string
  market: string
  field: SortField
  order: SortDirection
  onMarket: (market: string) => void
  onField: (field: SortField) => void
  onOrder: () => void
}

export default function StockListOverview({ stocks, liveStatus, market, field, order, onMarket, onField, onOrder }: Props) {
  const markets = [...new Set(stocks.map(s => s.market).filter(Boolean))].sort()
  const live = stocks.filter(s => s.dataSource === 'kis')
  const at = Math.max(...live.map(s => s.lastUpdatedAt ?? 0))
  const status = liveStatus === 'loading' ? '시세 확인 중' : !live.length ? '저장 시세'
    : live.length === stocks.length ? formatSnapshotTime(at) + ' 기준' : '일부 저장 시세'
  const Sort = order === 'desc' ? ArrowDown : ArrowUp
  return (
    <>
      <div className="ta-stock-heading">
        <h2>관련 종목</h2><span>{status}</span>
      </div>
      <div className="ta-controls">
        {markets.length > 1 && (
          <select aria-label="시장 선택" value={market} onChange={e => onMarket(e.target.value)}>
            <option value="">전체 시장</option>
            {markets.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
        <select aria-label="종목 정렬 기준" value={field} onChange={e => onField(e.target.value as SortField)}>
          <option value="change">등락률</option>
          <option value="volume">거래량</option>
          <option value="price">주가</option>
          <option value="name">종목명</option>
        </select>
        <button type="button" aria-label={order === 'desc' ? '오름차순으로 바꾸기' : '내림차순으로 바꾸기'} onClick={onOrder}>
          <Sort size={17} aria-hidden />
        </button>
      </div>
    </>
  )
}
