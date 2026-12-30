'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, Link2, SlidersHorizontal, X } from 'lucide-react'
import { GlassCard } from '@/components/tli/glass-card'
import { MAX_COMPARE_THEMES, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { STAGE_CONFIG, type DisplayStage } from '@/lib/tli/types'
import { useComparison, useComparisonCatalog } from '../../_services/use-comparison'
import { VerificationSummary } from '../../_components/verification-summary'
import { LineKey } from './line-key'
import { ThemePicker } from './theme-picker'
import { ScoreHistory } from './score-history'
import { StockIntersection } from './stock-intersection'

function Retry({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <GlassCard className="p-5 text-sm text-slate-300">
      <p role="status">{label} <button type="button" className="min-h-10 px-2 text-emerald-300 underline" onClick={onClick}>다시 시도</button></p>
    </GlassCard>
  )
}

export default function ComparisonScreen() {
  const params = useSearchParams()
  const catalog = useComparisonCatalog()
  const [editing, setEditing] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')
  const requested = (params.get('ids') ?? '').split(',').map(id => id.trim().toLowerCase()).filter(Boolean)
  const byId = new Map(catalog.data?.themes.map(t => [t.id, t]))
  const themes = [...new Set(requested)].map(id => byId.get(id))
    .filter((t): t is ComparisonTheme => Boolean(t)).slice(0, MAX_COMPARE_THEMES)
  const ids = themes.map(t => t.id)
  const comparison = useComparison(ids)
  const history = comparison.data
  const matches = history && themes.length >= 2 && history.themes.length === themes.length
    && history.themes.every((s, i) => s.id === ids[i])
  const picking = editing || themes.length < 2

  function select(next: ComparisonTheme[]) {
    const query = next.map(t => t.id).join(',')
    window.history.replaceState(null, '', query ? `/themes/compare?ids=${query}` : '/themes/compare')
    setEditing(false)
    setCopyMessage('')
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopyMessage('비교 링크를 복사했습니다.')
    } catch {
      setCopyMessage('주소창에서 링크를 복사해 주세요.')
    }
  }

  return (
    <main className="min-h-screen bg-black bg-[radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.09),transparent_45%)] px-3 pb-20 pt-24 text-white sm:px-6 sm:pt-32">
      <div className="mx-auto max-w-6xl space-y-6">
        <Link href="/themes" className="inline-flex min-h-10 items-center gap-2 text-sm text-slate-300 hover:text-emerald-300">
          <ArrowLeft size={16} aria-hidden /> 테마 목록
        </Link>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">테마 <span className="text-emerald-400">나란히 보기</span></h1>
            <p className="mt-2 break-keep text-sm leading-relaxed text-slate-300">최대 5개 테마의 종합점수 추이와 공통 종목을 비교합니다.</p>
          </div>
          {!picking && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-3 text-sm text-slate-200 hover:border-emerald-400">
                <Link2 size={16} aria-hidden /> 링크 복사
              </button>
              <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-bold text-slate-950 hover:bg-emerald-300">
                <SlidersHorizontal size={16} aria-hidden /> 테마 변경
              </button>
            </div>
          )}
        </header>
        {copyMessage && <p role="status" className="text-sm text-emerald-300">{copyMessage}</p>}
        {catalog.isLoading ? <p role="status">테마를 불러오고 있습니다.</p>
          : !catalog.data?.themes.length ? <Retry label="비교할 테마를 불러오지 못했습니다." onClick={() => void catalog.refetch()} />
            : (
              <>
                {requested.length !== themes.length && <p role="status" className="text-sm text-amber-200">중복되거나 찾을 수 없는 테마, 5개를 초과한 테마는 제외했습니다.</p>}
                {picking ? (
                  <ThemePicker key={ids.join()} catalog={catalog.data} initial={themes} onApply={select}
                    onCancel={themes.length >= 2 ? () => setEditing(false) : undefined} />
                ) : (
                  <>
                    <ul className="grid grid-cols-2 gap-3 lg:flex">
                      {themes.map((theme, i) => {
                        const series = matches ? history.themes[i] : undefined
                        const stage = series?.isReigniting ? '재점화' : STAGE_CONFIG[series?.stage as DisplayStage]?.label
                        return (
                          <li key={theme.id} className="min-w-0 flex-1 rounded-2xl border border-slate-700/70 bg-slate-900/70 p-4">
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-2 text-xs text-slate-300"><LineKey index={i} />{i === 0 ? '기준' : '비교'}</span>
                              <button type="button" onClick={() => select(themes.filter(t => t.id !== theme.id))}
                                className="-mr-2 flex size-10 items-center justify-center text-slate-400 hover:text-white" aria-label={`${theme.name} 비교에서 제외`}><X size={16} /></button>
                            </div>
                            <Link href={`/themes/${theme.id}`} className="block break-keep font-semibold hover:text-emerald-300">{theme.name}</Link>
                            <p className="my-2 flex flex-wrap items-baseline gap-2 text-sm text-slate-300">
                              <strong className="text-2xl tabular-nums text-white">{series?.score ?? '—'}</strong>
                              {series?.score != null ? stage : series ? '최근 30일 기록 없음' : ''}
                            </p>
                            <p className="text-xs leading-relaxed text-slate-400">{theme.symbols.length}종목 {series?.asOf && ` · ${series.asOf} 점수`}</p>
                          </li>
                        )
                      })}
                    </ul>
                    {comparison.isLoading ? <p role="status">날짜별 점수를 불러오고 있습니다.</p>
                      : matches ? <ScoreHistory data={history} themes={themes} />
                        : <Retry label="선택한 테마의 점수를 확인할 수 없습니다." onClick={() => { void catalog.refetch(); void comparison.refetch() }} />}
                    <StockIntersection key={ids.join()} themes={themes} stocks={catalog.data.stocks} />
                    <GlassCard className="p-4 sm:p-6"><VerificationSummary themes={themes} /></GlassCard>
                  </>
                )}
              </>
            )}
        <p className="text-center text-xs leading-relaxed text-slate-400">
          공통 종목 수와 종합점수는 관측 정보입니다. 과거 흐름이 반복되거나 주가가 같은 방향으로 움직인다는 뜻이 아닙니다.
          <br />매수·매도 판단의 근거로 사용하지 마세요.{' '}
          <Link href="/themes/methodology" className="text-emerald-300 underline">산출 방법</Link>
        </p>
      </div>
    </main>
  )
}
