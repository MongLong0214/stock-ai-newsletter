'use client'

import { lazy, Suspense, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import DetailHeader from './detail-header'
import StockList from './stock-list'
import NewsHeadlines from './news-headlines'
import { DetailLoading } from './detail-loading'
import { DetailError } from './detail-error'
import { useGetThemeDetail } from '../_services/use-get-theme-detail'
import { useKisStockSnapshots } from './stock-list-kis'
import type { Stock } from './stock-list-utils'
import type { ThemeDetail } from '@/lib/tli/types'

const ComparisonWorkspace = lazy(() => import('./comparison-workspace'))

function ScoreHistory({ theme }: { theme: ThemeDetail }) {
  const [open, setOpen] = useState(false)
  if (!theme.lifecycleCurve.length || theme.score.observed === false) return null
  return (
    <details className="ta-history" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <span>종합점수 추이</span>
        <span className="ta-score">{theme.score.value}점</span>
        <ChevronDown size={17} aria-hidden />
      </summary>
      {open && (
        <Suspense fallback={<p role="status">차트를 불러오는 중…</p>}>
          <ComparisonWorkspace
            themeName={theme.name}
            currentData={theme.lifecycleCurve}
            newsTimeline={theme.newsTimeline}
            interestTimeline={theme.interestTimeline}
            shouldReduceMotion
          />
        </Suspense>
      )}
    </details>
  )
}

export default function DetailContent({ id, initialData }: { id: string; initialData?: ThemeDetail }) {
  const { data: theme, isLoading, error } = useGetThemeDetail(id, initialData)
  const { liveSnapshots, liveStatus } = useKisStockSnapshots(theme?.stocks ?? [])
  const stocks = useMemo<Stock[]>(() => (theme?.stocks ?? []).map(stock => {
    const snapshot = liveSnapshots.get(stock.symbol)
    return snapshot ? {
      ...stock, ...snapshot, priceChangePct: snapshot.changeRate,
      lastUpdatedAt: snapshot.timestamp, dataSource: 'kis',
    } : { ...stock, dataSource: 'stored' }
  }), [liveSnapshots, theme?.stocks])

  if (isLoading) return <DetailLoading />
  if (error || !theme) return <DetailError message={error?.message || '알 수 없는 오류가 발생했어요'} />
  return (
    <main className="ta-main">
      <div className="ta-shell">
        <DetailHeader theme={theme} />
        <ScoreHistory theme={theme} />
        <div className="ta-support">
          {stocks.length > 0 && <StockList key={theme.id} stocks={stocks} liveStatus={liveStatus} />}
          {!!theme.recentNews?.length && <NewsHeadlines key={'news-' + theme.id} articles={theme.recentNews} />}
        </div>
        <footer>관심도와 종합점수는 투자 권유가 아닙니다.</footer>
      </div>
    </main>
  )
}
