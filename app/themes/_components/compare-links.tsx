'use client'

import Link from 'next/link'
import { ChevronRight, GitCompareArrows } from 'lucide-react'
import { themeChoices } from '@/lib/tli/theme-comparison'
import { useComparisonCatalog } from '../_services/use-comparison'

export function CompareLink({ themeId }: { themeId?: string }) {
  return (
    <Link
      href={themeId ? `/themes/compare?ids=${themeId}` : '/themes/compare'}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-3 py-2 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-300 sm:px-4"
    >
      <GitCompareArrows size={17} aria-hidden />테마 비교
    </Link>
  )
}

export function RelatedThemes({ themeId }: { themeId: string }) {
  const { data, isLoading, isError, refetch } = useComparisonCatalog()
  const base = data?.themes.find(t => t.id === themeId)
  const matches = data && base ? themeChoices(data, base, '', true).slice(0, 3) : []
  return (
    <section className="mb-8 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-6" aria-label="테마 비교">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white sm:text-lg">종목이 겹치는 테마</h2>
        <CompareLink themeId={themeId} />
      </div>
      {base && matches.length > 0 ? (
        <div className="mt-3 grid divide-y divide-slate-800 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {matches.map(({ theme, shared }) => {
            const subset = theme.symbols.length === shared
            const superset = base.symbols.length === shared
            const overlap = subset && superset ? `${shared}종목 모두 동일`
              : subset ? `${shared}종목 모두 ${base.name}에 포함`
                : superset ? `${base.name} ${shared}종목 모두 포함` : `${theme.symbols.length}종목 중 ${shared}종목 공통`
            return (
              <Link key={theme.id} href={`/themes/compare?ids=${themeId},${theme.id}`} prefetch={false}
                className="group flex min-h-14 min-w-0 items-center justify-between gap-3 py-3 text-sm break-keep sm:px-4 sm:first:pl-0 sm:last:pr-0">
                <span>
                  <span className="block font-medium text-white group-hover:text-emerald-300">{theme.name}</span>
                  <span className="mt-1 block text-slate-400">{overlap}</span>
                </span>
                <ChevronRight size={17} aria-hidden className="shrink-0 text-slate-400 group-hover:text-emerald-300" />
              </Link>
            )
          })}
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-400" role="status">
          {isLoading ? '공통 종목 확인 중…' : isError || !base
            ? <>목록을 불러오지 못했어요. <button type="button" className="min-h-11 text-emerald-300 underline" onClick={() => void refetch()}>다시 시도</button></>
            : !base.symbols.length ? '등록된 구성 종목이 없어요.' : '다른 테마와 겹치는 종목이 없어요.'}
        </p>
      )}
    </section>
  )
}
