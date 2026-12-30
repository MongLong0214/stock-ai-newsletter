'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { VerificationSummary } from '../../../_components/verification-summary'
import { SearchOutlookCard } from './search-outlook-card'
import { useGetThemePrediction } from '../../_services/use-get-theme-prediction'
import { formatPredictionSnapshotCard, getPredictionSnapshotForPresentation } from './presentation'

export default function ThemePrediction({ themeId }: { readonly themeId: string }) {
  const { data: snapshot, isLoading, isError, refetch } = useGetThemePrediction(themeId)
  const [open, setOpen] = useState(false)
  const item = getPredictionSnapshotForPresentation(snapshot, { isLoading, isError })
  const view = item && formatPredictionSnapshotCard(item)
  if (isError) {
    return (
      <p role="status" className="text-sm text-slate-400">
        관심도 전망을 불러오지 못했어요.{' '}
        <button type="button" className="min-h-11 text-emerald-300 underline" onClick={() => void refetch()}>다시 시도</button>
      </p>
    )
  }
  if (isLoading) return <p role="status" className="min-h-12 text-sm text-slate-400">관심도 전망 확인 중…</p>
  if (item === null) return <SearchOutlookCard themeId={themeId} />
  if (!item || !view || item.abstain || item.pRise == null) {
    return (
      <details className="group rounded-xl border border-slate-800 bg-slate-900/40 text-sm"
        onToggle={e => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 marker:hidden [&::-webkit-details-marker]:hidden">
          <h2 className="mr-auto font-medium text-white">5거래일 관심도 전망</h2>
          <span className="text-slate-400">{item?.abstain ? '자료 확인 필요' : '검증 중'}</span>
          <ChevronDown size={16} aria-hidden className="text-slate-400 group-open:rotate-180" />
        </summary>
        {open && (
          <div className="space-y-2 px-4 pb-4 text-sm leading-relaxed break-keep text-slate-300">
            {view?.reasonLabel && <p>{view.reasonLabel}</p>}
            <VerificationSummary themeId={themeId.toLowerCase()} />
          </div>
        )}
      </details>
    )
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-5 text-sm break-keep">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">5거래일 관심도 전망</h2>
        <time dateTime={item.predictionDate} className="text-xs text-slate-400">{item.predictionDate} 기준</time>
      </div>
      <p className="text-lg leading-relaxed text-slate-100">
        다음 5거래일 평균 검색 관심도가 직전 5거래일보다 10% 이상 높아질 확률은{' '}
        <strong className="text-2xl text-emerald-300">{view.probabilityLabel}</strong>예요.
      </p>
      <p className="text-slate-300">{view.ciLabel && `예상 범위 ${view.ciLabel} · `}{view.trailingPrecisionLabel}</p>
      <p className="text-xs text-slate-400">검색 관심도에 대한 전망입니다. 매수·매도 판단의 근거로 사용하지 마세요.</p>
    </section>
  )
}
