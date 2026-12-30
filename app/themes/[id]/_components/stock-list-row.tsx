import { ChevronDown, ArrowUpRight } from 'lucide-react'
import { formatPrice, formatVolume } from '@/lib/tli/format-utils'
import { formatChange, type Stock } from './stock-list-utils'

function quote(value?: number | null) {
  return value != null && Number.isFinite(value) && value > 0 ? formatPrice(value) + '원' : null
}

export function StockRow({ stock: s, volumeFirst }: { stock: Stock; volumeFirst: boolean }) {
  const delta = s.priceChangePct
  const direction = delta == null || delta === 0 ? undefined : delta > 0 ? 'up' : 'down'
  const price = quote(s.currentPrice)
  const volume = s.volume != null ? formatVolume(s.volume) + '주' : null
  const metrics = [
    volumeFirst ? ['주가', price] : ['거래량', volume],
    ['전일 종가', quote(s.previousClose)], ['시가', quote(s.openPrice)], ['고가', quote(s.highPrice)], ['저가', quote(s.lowPrice)],
    ['52주 고가', quote(s.week52High)], ['52주 저가', quote(s.week52Low)],
    ['거래대금', s.tradingValue != null ? formatPrice(s.tradingValue) + '원' : null],
    ['시가총액', s.marketCap != null ? formatPrice(s.marketCap) + '억 원' : null],
    ['PER', s.per != null ? s.per + '배' : null], ['PBR', s.pbr != null ? s.pbr + '배' : null],
  ]
  return (
    <details className="ta-row">
      <summary>
        <span>{s.name}</span>
        <span><span className="sr-only">{volumeFirst ? '거래량 ' : '주가 '}</span>{(volumeFirst ? volume : price) ?? '—'}</span>
        <span data-trend={direction}><span className="sr-only">등락률 </span>{delta != null && Number.isFinite(delta) ? formatChange(delta) : '—'}</span>
        <ChevronDown size={15} aria-hidden />
      </summary>
      <div className="ta-quotes">
        <a href={'https://finance.naver.com/item/main.naver?code=' + encodeURIComponent(s.symbol)}
          target="_blank" rel="noopener noreferrer" aria-label={s.name + ' 네이버 증권에서 보기 (새 탭)'}>
          {s.market} {s.symbol} <ArrowUpRight size={15} aria-hidden />
        </a>
        {s.dataSource === 'stored' && <span>저장 시세</span>}
        <dl>{metrics.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>
    </details>
  )
}
