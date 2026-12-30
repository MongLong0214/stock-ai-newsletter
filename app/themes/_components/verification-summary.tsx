'use client'

import type { InputState } from '@/lib/tli/verification-status'
import { useVerificationStatus } from '../_services/use-comparison'

const inputText: Record<InputState, string> = {
  usable: '검증 자료를 확보했어요.',
  interest: '검색량 기록이 부족해요.',
  news: '뉴스 기록이 부족해요.',
  absent: '이번 검증 대상에서 빠졌어요.',
  unavailable: '검증 자료가 부족해요.',
}

export function VerificationSummary({ themeId }: { themeId: string }) {
  const { data, isLoading, isError, refetch } = useVerificationStatus()
  if (isLoading) return <p role="status">검증 현황 확인 중…</p>
  if (isError || !data) return (
    <p role="status">
      검증 현황을 확인하지 못했어요.{' '}
      <button type="button" className="min-h-11 text-emerald-300 underline" onClick={() => void refetch()}>다시 시도</button>
    </p>
  )
  const status = data.themes[themeId]
  return (
    <>
      <p>새 데이터에서도 검색 관심도 변화를 예측할 수 있는지 확인하고 있어요.</p>
      {status && data.matureWeeks > 0 && (
        <p>관측을 마친 {data.matureWeeks}주 중 이 테마의 결과는 <strong className="text-white">{status.completeWeeks}주</strong>가 확정됐어요.</p>
      )}
      <p className="text-xs text-slate-400">
        {data.latestDate} 기준 · {!data.latestEligible ? '전체 검증 요건을 충족하지 못해 이 주는 제외했어요.'
          : status ? inputText[status.input] : '자료를 확인하고 있어요.'}
      </p>
    </>
  )
}
