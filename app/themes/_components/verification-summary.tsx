'use client'

import type { InputState } from '@/lib/tli/verification-status'
import { useVerificationStatus } from '../_services/use-comparison'

const inputText: Record<InputState, string> = {
  usable: '검증용 입력 확보',
  interest: '검색량 자료 요건 미충족',
  news: '뉴스 관측일 부족',
  absent: '이번 주 검증 대상에 미포함',
  unavailable: '입력 자료 부족',
}

export function VerificationSummary({ themes }: { themes: { id: string; name?: string }[] }) {
  const { data, isLoading, isError, refetch } = useVerificationStatus()
  if (isLoading) return <p role="status" className="text-sm text-slate-400">검증 현황을 확인하고 있습니다.</p>
  if (isError || !data) return (
    <p role="status" className="text-sm text-slate-300">
      지금은 검증 현황을 확인할 수 없습니다.{' '}
      <button type="button" className="text-emerald-300 underline" onClick={() => void refetch()}>다시 시도</button>
    </p>
  )

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-white">관심도 전망 검증 현황</h3>
        <span className="text-xs text-slate-400">최근 판정 기준일 {data.latestDate}</span>
      </div>
      <ul className="divide-y divide-slate-700/60">
        {themes.map(({ id, name }) => {
          const status = data.themes[id]
          return (
            <li key={id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
              {name && <span className="grow text-slate-200">{name}</span>}
              {status ? (
                <>
                  <span className="tabular-nums text-white">
                    결과 확정 <strong className="text-emerald-300">{status.completeWeeks}주</strong> / {data.matureWeeks}주
                  </span>
                  <span className={status.input === 'usable' ? 'text-slate-300' : 'text-amber-200'}>
                    {inputText[status.input]}
                  </span>
                </>
              ) : <span className="text-slate-400">집계 대기</span>}
            </li>
          )
        })}
      </ul>
      {!data.latestEligible && <p className="text-xs text-amber-200">최근 기준 주는 전체 데이터 요건을 충족하지 않아 검증 집계에서 제외했습니다.</p>}
      <p className="text-xs leading-relaxed text-slate-400 break-keep">
        전체 검증 대상 중 관측 기간이 끝난 {data.matureWeeks}주를 기준으로 집계합니다.
        {data.pendingWeeks > 0 && ` 추가 ${data.pendingWeeks}주는 관측 중입니다.`}
        {' '}주 수는 정확도를 뜻하지 않습니다. 새 데이터에서 예측 성능을 확인한 뒤 전망 공개 여부를 결정합니다.
      </p>
    </div>
  )
}
