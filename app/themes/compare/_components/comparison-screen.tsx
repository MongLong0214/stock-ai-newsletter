'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Check, Link2, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { resolveSelection, type Period } from '@/lib/tli/comparison-insights'
import { MAX_COMPARE_THEMES, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { UUID_RE } from '@/lib/tli/uuid'
import { useComparison, useComparisonCatalog } from '../../_services/use-comparison'
import { ThemePicker } from './theme-picker'
import { ScoreHistory } from './score-history'
import { StockIntersection } from './stock-intersection'

function Retry({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="tc-panel flex flex-wrap items-center justify-between gap-4 p-6 text-sm text-slate-300">
      <p role="status">{label}</p>
      <button type="button" className="tc-button" onClick={onClick}><RefreshCw size={16} aria-hidden />다시 시도</button>
    </div>
  )
}

function Pending({ label }: { label: string }) {
  return (
    <div role="status" className="tc-panel tc-pending flex flex-col justify-center gap-4 p-6 sm:p-10">
      <span className="sr-only">{label}</span>
      <div className="h-4 w-20 rounded-md bg-white/10" />
      <div className="h-9 w-2/3 rounded-lg bg-white/10" />
      <div className="h-5 w-1/2 rounded-md bg-white/5" />
    </div>
  )
}

function compareUrl(ids: string[], period: Period) {
  return '/themes/compare?ids=' + ids.join(',') + (period === 7 ? '' : '&days=' + period)
}

function ShareLink({ path }: { path: string }) {
  const [result, setResult] = useState<'ok' | 'manual' | null>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href)
      setResult('ok')
    } catch {
      setResult('manual')
    }
  }
  return (
    <>
      <button type="button" onClick={copy} className="tc-button tc-share" aria-label="비교 링크 복사" title="비교 링크 복사">
        {result === 'ok' ? <Check size={17} aria-hidden /> : <Link2 size={18} aria-hidden />}
        <span className="hidden sm:inline">{result === 'ok' ? '복사 완료' : '링크 복사'}</span>
      </button>
      <div role="status" className="tc-notice" key={result} onAnimationEnd={() => setResult(null)}>
        {result === 'ok' && '비교 링크를 복사했어요'}
      </div>
      {result === 'manual' && (
        <input className="tc-copy" value={new URL(path, window.location.origin).href}
          readOnly onFocus={e => e.target.select()} aria-label="복사할 비교 링크" />
      )}
    </>
  )
}

export default function ComparisonScreen() {
  const params = useSearchParams()
  const catalog = useComparisonCatalog()
  const [editing, setEditing] = useState(false)
  const days = Number(params.get('days'))
  const period = days === 14 || days === 30 ? days : 7
  const requested = (params.get('ids') ?? '').split(',').map(id => id.trim().toLowerCase()).filter(Boolean)
  const { themes, excluded } = catalog.data ? resolveSelection(catalog.data, requested) : { themes: [], excluded: 0 }
  const ids = themes.map(t => t.id)
  // Shared links already specify their series. Wait for the catalog to validate membership before display.
  const direct = catalog.isLoading && requested.length >= 2 && requested.length <= MAX_COMPARE_THEMES
    && requested.every(id => UUID_RE.test(id)) && new Set(requested).size === requested.length
  const comparison = useComparison(direct ? requested : ids)
  const history = comparison.data
  const matches = history && themes.length >= 2 && history.themes.length === themes.length
    && history.themes.every((s, i) => s.id === ids[i])
  const path = compareUrl(ids, period)

  function select(next: ComparisonTheme[]) {
    const url = compareUrl(next.map(t => t.id), period)
    if (url !== window.location.pathname + window.location.search) window.history.pushState(null, '', url)
    setEditing(false)
  }

  return (
    <main className="tc-main">
      <div className="mx-auto max-w-[1080px]">
        <header className="tc-header">
          <div className="flex items-center gap-1 sm:gap-3">
            <Link href="/themes" className="tc-icon -ml-2" aria-label="테마 목록으로"><ArrowLeft size={22} aria-hidden /></Link>
            <h1 className="text-[22px] font-bold text-white sm:text-3xl">테마 비교</h1>
          </div>
          {themes.length >= 2 && (
            <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
              <ShareLink path={path} key={path} />
              <button type="button" onClick={() => setEditing(true)} aria-haspopup="dialog" className="tc-button tc-primary">
                <SlidersHorizontal size={16} aria-hidden />테마 변경
              </button>
            </div>
          )}
        </header>
        {catalog.isLoading ? <Pending label="테마를 불러오고 있어요" />
          : !catalog.data?.themes.length ? <Retry label="테마를 불러오지 못했어요." onClick={() => void catalog.refetch()} />
            : (
              <>
                {excluded > 0 && (
                  <p role="status" className="mb-4 text-sm text-amber-200">중복 또는 미등록 테마와 5개를 넘는 선택은 제외했어요.</p>
                )}
                {(editing || themes.length < 2) && (
                  <ThemePicker key={'select-' + ids.join()} catalog={catalog.data} initial={themes} onApply={select}
                    onCancel={themes.length >= 2 ? () => setEditing(false) : undefined} />
                )}
                {themes.length >= 2 && (
                  <div className="space-y-4 sm:space-y-5" key={ids.join()}>
                    {comparison.isLoading ? <Pending label="점수를 비교하고 있어요" />
                      : matches ? <ScoreHistory data={history} themes={themes} period={period}
                        onPeriod={d => window.history.replaceState(null, '', compareUrl(ids, d))} />
                        : <Retry label="선택한 테마의 점수를 확인할 수 없어요." onClick={() => { void catalog.refetch(); void comparison.refetch() }} />}
                    <StockIntersection themes={themes} stocks={catalog.data.stocks} />
                    <div className="flex flex-wrap items-center justify-between gap-x-4 text-xs text-slate-400">
                      <p>종합점수는 주가 전망이나 매매 신호가 아닙니다.</p>
                      <Link href="/themes/methodology" className="inline-flex min-h-11 items-center gap-1 hover:text-white">
                        점수 산출 방법 <ArrowUpRight size={14} aria-hidden />
                      </Link>
                    </div>
                  </div>
                )}
              </>
            )}
      </div>
    </main>
  )
}
