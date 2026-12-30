'use client'

import Link from 'next/link'
import { ArrowRight, GitCompareArrows } from 'lucide-react'
import { GlassCard } from '@/components/tli/glass-card'
import { themeChoices } from '@/lib/tli/theme-comparison'
import { useComparisonCatalog } from '../_services/use-comparison'

export function CompareLink({ themeId }: { themeId?: string }) {
  return (
    <Link
      href={themeId ? `/themes/compare?ids=${themeId}` : '/themes/compare'}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-300"
    >
      <GitCompareArrows size={17} aria-hidden /> 테마 비교하기 <ArrowRight size={16} aria-hidden />
    </Link>
  )
}

export function RelatedThemes({ themeId }: { themeId: string }) {
  const { data, isLoading, isError } = useComparisonCatalog()
  const base = data?.themes.find(t => t.id === themeId)
  const matches = data && base ? themeChoices(data, base, '', true).slice(0, 3) : []
  return (
    <GlassCard className="mb-8 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">종목이 겹치는 테마</h2>
          <p className="mt-1 text-sm text-slate-400">현재 공통 종목 수가 많은 순으로 최대 3개를 보여줍니다.</p>
        </div>
        <CompareLink themeId={themeId} />
      </div>
      {matches.length > 0 ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {matches.map(({ theme, shared }) => (
            <Link
              key={theme.id}
              href={`/themes/compare?ids=${themeId},${theme.id}`}
              prefetch={false}
              className="group flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/60 bg-black/20 p-4 text-sm hover:border-emerald-400/70"
            >
              <span className="break-keep font-medium text-white group-hover:text-emerald-300">{theme.name}</span>
              <span className="inline-flex items-center gap-1 text-emerald-300">공통 {shared}종목 <ArrowRight size={14} aria-hidden /></span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-300" role="status">
          {isLoading ? '공통 종목을 확인하고 있습니다.' : isError || !base
            ? '지금은 공통 종목을 확인할 수 없습니다.'
            : '현재 겹치는 종목이 없습니다. 다른 테마를 골라 점수 추이를 비교해 보세요.'}
        </p>
      )}
    </GlassCard>
  )
}
