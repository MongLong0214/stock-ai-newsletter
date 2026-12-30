'use client'

import { Activity, ChevronDown } from 'lucide-react'
import type { AttentionBrief } from '@/lib/tli/attention-brief'
import { getLastFinalizedTradingDate, isKoreanTradingDate } from '@/lib/tli/trading-calendar'
import { useGetThemePrediction } from '../../_services/use-get-theme-prediction'
import { availableForecast, currentTitle, historyResult, labels, observedChange } from './attention-copy'

type Props = {
  themeId: string
  attention?: AttentionBrief | null
  timeline?: readonly { date: string; value: number }[]
}

const day = (date: string) => Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8, 10)) + '일'

function RecentBars({ timeline, date }: Pick<Props, 'timeline'> & { date: string }) {
  const points = timeline?.filter(p => p.date <= date && isKoreanTradingDate(p.date)).slice(-10)
  if (!points || points.length < 10 || points.at(-1)?.date !== date) return null
  const max = Math.max(...points.map(p => p.value))
  if (!Number.isFinite(max) || max <= 0) return null
  return (
    <div className="ta-bars" aria-hidden="true">
      {[points.slice(0, 5), points.slice(5)].map((block, i) => (
        <div key={i}>
          <div>{block.map(p => <i key={p.date} style={{ height: p.value / max * 100 + '%' }} />)}</div>
          <span>{i === 0 ? '직전 5일' : '최근 5일'}</span>
        </div>
      ))}
    </div>
  )
}

export default function ThemePrediction({ themeId, attention: a, timeline }: Props) {
  const { data, isLoading, isError, refetch } = useGetThemePrediction(themeId)
  const forecast = !isError && !isLoading ? availableForecast(data, themeId, getLastFinalizedTradingDate()) : null
  const date = forecast?.date ?? a?.date
  const history = a?.history
  const result = history && historyResult(history)
  if (!forecast && !a && isLoading) return <div className="ta-pending" aria-busy="true" aria-label="검색 관심도" />
  if (!forecast && !a && !isError) return (
    <section className="ta-empty">
      <h2>검색 관심도</h2>
      <p>최근 10거래일을 비교할 자료가 부족해요.</p>
    </section>
  )

  return (
    <section className="ta-hero" aria-labelledby="ta-title">
      <div className="ta-heading">
        <h2 id="ta-title"><Activity size={18} aria-hidden />검색 관심도{forecast && ' 전망'}</h2>
        {date && <time dateTime={date}>{day(date)} 기준</time>}
      </div>
      {forecast ? (
        <div className="ta-message">
          <p className="ta-title">{forecast.summary}</p>
          <p className="ta-context">다음 5거래일 평균이 10% 이상 오를 확률 <strong>{forecast.label}</strong></p>
        </div>
      ) : a && (
        <div className="ta-message">
          <div className="ta-copy">
            <p className="ta-title">{currentTitle(a)}</p>
            <p className="ta-context">5거래일 평균, 직전 대비 <strong data-trend={a.direction}>{observedChange(a.changePct)}</strong></p>
          </div>
          <RecentBars timeline={timeline} date={a.date} />
        </div>
      )}
      {!forecast && a && result && (
        <div className="ta-pattern">
          <span>과거 {labels[a.direction]} 직후 5거래일</span>
          <strong data-trend={result.direction}>{result.text}</strong>
        </div>
      )}
      {isError && (
        <p role="status" className="ta-retry">
          전망을 불러오지 못했어요. <button type="button" onClick={() => void refetch()}>다시 시도</button>
        </p>
      )}
      {(a || forecast) && (
        <details className="ta-method">
          <summary>산출 기준 <ChevronDown size={15} aria-hidden /></summary>
          {forecast ? (
            <p>확률 추정 범위는 {forecast.interval}입니다. 기준일까지 5거래일과 다음 5거래일의 평균 검색 관심도를 비교합니다. 10% 이상 오르지 않는 경우에는 보합과 하락이 모두 포함됩니다.</p>
          ) : (
            <>
              <p>네이버 데이터랩 검색 관심도의 5거래일 평균을 직전 5거래일과 비교합니다. 10% 이상 오르면 상승, 10% 이상 내리면 하락, 그 사이는 보합입니다.</p>
              {a?.spike ? <p>하루에 최근 5거래일 관심도의 절반 이상이 몰렸습니다. 그날을 제외하면 평균이 직전보다 높지 않습니다.</p>
                : a?.reversal ? <p>최근 5거래일 중 처음 이틀의 평균과 비교해 사흘째와 나흘째 모두 10% 이상 움직인 뒤, 마지막 날 반대편으로 10% 이상 넘어섰습니다.</p>
                : a?.recent && <p>최근 흐름은 마지막 3거래일의 평균을 그 앞 2거래일과 비교합니다.</p>}
              {history && <p>이 테마가 같은 방향을 보인 직후 5거래일의 기록입니다. {history.first}부터 {history.last}까지 결과 기간이 겹치지 않는 {history.total}건 중 상승 {history.up}번, 보합 {history.level}번, 하락 {history.down}번입니다. 과거 횟수로 미래 확률을 추정하지 않습니다.</p>}
            </>
          )}
          <p>검색 관심도는 주가나 수익률을 예측하지 않습니다.</p>
        </details>
      )}
    </section>
  )
}
