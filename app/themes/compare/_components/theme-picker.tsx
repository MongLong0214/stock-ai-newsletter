'use client'

import { useState } from 'react'
import { Check, Plus, Search, X } from 'lucide-react'
import { GlassCard } from '@/components/tli/glass-card'
import { MAX_COMPARE_THEMES, themeChoices, type ComparisonCatalog, type ComparisonTheme } from '@/lib/tli/theme-comparison'

interface Props {
  catalog: ComparisonCatalog
  initial: ComparisonTheme[]
  onApply: (themes: ComparisonTheme[]) => void
  onCancel?: () => void
}

export function ThemePicker({ catalog, initial, onApply, onCancel }: Props) {
  const [draft, setDraft] = useState(initial)
  const [search, setSearch] = useState('')
  const [sharedOnly, setSharedOnly] = useState(false)
  const base = draft[0]
  const choices = themeChoices(catalog, base, search, sharedOnly).filter(c => !draft.some(t => t.id === c.theme.id))
  const full = draft.length >= MAX_COMPARE_THEMES

  function remove(id: string) {
    if (id === base?.id) setSharedOnly(false)
    setDraft(draft.filter(t => t.id !== id))
  }

  return (
    <GlassCard className="space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-white">테마 선택 <span className="ml-1 text-emerald-300">{draft.length} / {MAX_COMPARE_THEMES}</span></h2>
        <button type="button" onClick={() => { setDraft([]); setSearch(''); setSharedOnly(false) }}
          className="px-1 py-2 text-sm text-slate-300 hover:text-white">선택 초기화</button>
      </div>
      {draft.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {draft.map((theme, i) => (
            <li key={theme.id}>
              <button type="button" aria-label={`${theme.name} 선택 해제`} onClick={() => remove(theme.id)}
                className="flex min-h-10 items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 text-sm text-emerald-100 hover:bg-emerald-500/20">
                {i === 0 && <span className="text-xs text-emerald-300">기준</span>}{theme.name}<X size={15} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-400">처음 고른 테마를 기준으로 공통 종목이 많은 순서대로 정렬합니다.</p>}
      <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-black/40 px-3 text-slate-400 focus-within:border-emerald-400">
        <Search size={18} aria-hidden />
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off"
          aria-label="테마명, 종목명 또는 종목 코드로 검색" placeholder="테마명, 종목명 또는 종목 코드"
          className="min-w-0 flex-1 bg-transparent py-3 text-base text-white outline-none placeholder:text-slate-500" />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 sm:text-sm">
        <label className="flex min-h-8 items-center gap-2">
          <input type="checkbox" checked={sharedOnly} disabled={!base} onChange={e => setSharedOnly(e.target.checked)}
            className="size-4 accent-emerald-400" /> 기준 테마와 종목이 겹치는 테마만
        </label>
        <span aria-live="polite">{choices.length}개 선택 가능</span>
      </div>
      {full ? (
        <p className="text-sm text-amber-200">최대 5개를 선택했습니다. 바꾸려면 선택한 테마를 먼저 해제하세요.</p>
      ) : (
        <div className="grid max-h-[min(36vh,24rem)] gap-2 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {choices.map(({ theme, shared }) => (
            <button key={theme.id} type="button"
              onClick={() => { setDraft([...draft, theme]); setSearch('') }}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-black/20 px-3 py-3 text-left hover:border-emerald-400/70 focus-visible:outline-emerald-400">
              <span className="min-w-0">
                <span className="block break-keep text-sm text-white">{theme.name}</span>
                <span className="mt-1 block text-xs text-slate-400">
                  {theme.symbols.length}종목
                  {base && <span className={shared > 0 ? 'text-emerald-300' : ''}> · 공통 {shared}</span>}
                </span>
              </span>
              <Plus size={16} aria-hidden className="shrink-0 text-emerald-300" />
            </button>
          ))}
          {!choices.length && <p className="col-span-full py-5 text-center text-sm text-slate-300">조건에 맞는 다른 테마가 없습니다. 검색어나 필터를 바꿔보세요.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {onCancel && <button type="button" className="min-h-11 px-3 text-sm text-slate-300" onClick={onCancel}>취소</button>}
        <button type="button" onClick={() => onApply(draft)} disabled={draft.length < 2}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-400">
          {draft.length >= 2 && <Check size={16} aria-hidden />}
          {draft.length >= 2 ? `${draft.length}개 테마 비교하기` : draft.length === 1 ? '테마를 하나 더 선택하세요' : '2~5개를 선택하세요'}
        </button>
      </div>
    </GlassCard>
  )
}
