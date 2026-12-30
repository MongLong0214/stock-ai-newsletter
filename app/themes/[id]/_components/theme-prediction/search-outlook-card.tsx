'use client'

import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import type { SearchOutlook } from '@/lib/tli/search-outlook'

const directionText = {
  up: '검색 관심도가 높아질 가능성이 커요',
  level: '관심도가 유지될 가능성이 커요',
  down: '검색 관심도가 낮아질 가능성이 커요',
}

const options = [
  { key: 'up', label: '상승', color: 'text-rose-300' },
  { key: 'level', label: '유지', color: 'text-emerald-300' },
  { key: 'down', label: '하락', color: 'text-sky-300' },
] as const

type ResponseBody = {
  success: boolean
  data: SearchOutlook | null
  metadata?: { reason: 'quality' }
}

async function loadEstimate(themeId: string, signal: AbortSignal): Promise<ResponseBody> {
  const response = await fetch(`/api/tli/search-outlook?themeId=${encodeURIComponent(themeId)}`, { signal })
  if (!response.ok) throw new Error('관심도 전망 조회 실패')
  const result: ResponseBody = await response.json()
  if (!result.success) throw new Error('관심도 전망 조회 실패')
  return result
}

function shortDate(date: string) {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`
}

export function SearchOutlookCard({ themeId }: { readonly themeId: string }) {
  const { data: result, isError, isPending, refetch } = useQuery({
    queryKey: ['tli', 'search-outlook', themeId],
    queryFn: ({ signal }) => loadEstimate(themeId, signal),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 10 * 60 * 1000,
    retry: 1,
  })
  const item = result?.data
  if (isError || isPending || !item) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3 text-sm">
        <h2 className="font-medium text-white">5거래일 관심도 전망</h2>
        <p role="status" className="text-slate-400">
          {isError ? (
            <>전망을 불러오지 못했어요.{' '}
              <button type="button" className="min-h-11 text-emerald-300 underline" onClick={() => void refetch()}>다시 시도</button>
            </>
          ) : isPending ? '전망 계산 중…' : result?.metadata?.reason === 'quality'
            ? '최근 예측 오차를 점검하고 있어요.' : '비교할 수 있는 최근 검색 기록이 부족해요.'}
        </p>
      </section>
    )
  }
  const { direction, percentages, startDate, endDate } = item
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 px-4 pt-4 text-sm break-keep sm:px-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="font-semibold text-white">5거래일 관심도 전망</h2>
        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">통계 추정</span>
        <span className="ml-auto text-xs tabular-nums text-slate-300 max-[360px]:text-[11px]">
          <time dateTime={startDate}>{shortDate(startDate)}</time>~<time dateTime={endDate}>
            {startDate.slice(0, 7) === endDate.slice(0, 7) ? Number(endDate.slice(8)) + '일' : shortDate(endDate)}
          </time>
        </span>
      </div>
      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-lg font-semibold tracking-tight text-slate-100">
          {direction ? directionText[direction] : '검색 관심도 방향이 뚜렷하지 않아요'}
        </p>
        <dl className="grid grid-cols-3 divide-x divide-slate-700/70 lg:w-5/12">
          {options.map(({ key, label, color }) => (
            <div key={key} className="flex flex-col items-center justify-center gap-x-2 sm:flex-row">
              <dt className="text-sm text-slate-300">{label}</dt>
              <dd className={`text-xl font-semibold tabular-nums ${key === direction ? color : 'text-slate-100'}`}>
                {percentages[key]}%
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <details className="group mt-3 border-t border-slate-800 text-xs text-slate-400">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="mr-auto">직전 5거래일과 차이 10% 미만은 유지</span>
          <span className="shrink-0">산출 기준</span>
          <ChevronDown size={14} aria-hidden className="shrink-0 group-open:rotate-180" />
        </summary>
        <div className="space-y-1 pb-4 text-sm leading-relaxed text-slate-300">
          <p>{item.baseDate.slice(0, 4)}년 {shortDate(item.baseDate)}까지 5거래일 평균보다 다음 5거래일 평균이 10% 이상 높으면 상승, 10% 이상 낮으면 하락이에요.</p>
          <p>{shortDate(item.observedThrough)}까지의 검색 흐름과 여러 테마의 {item.trainingWeeks}주 기록 {item.trainingCount.toLocaleString('ko-KR')}건으로 추정한 확률이에요. 실제 예측 성능은 검증 중이에요.</p>
          <p className="text-xs text-slate-400">매수·매도 판단의 근거로 사용하지 마세요.</p>
        </div>
      </details>
    </section>
  )
}
