'use client'

import { useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { MAX_COMPARE_THEMES, themeChoices, type ComparisonCatalog, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { ComparisonDialog } from './comparison-dialog'
import { LineKey } from './line-key'

interface Props {
  catalog: ComparisonCatalog
  initial: ComparisonTheme[]
  onApply: (themes: ComparisonTheme[]) => void
  onCancel?: () => void
}

export function ThemePicker({ catalog, initial, onApply, onCancel }: Props) {
  const [draft, setDraft] = useState(initial)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(25)
  const base = draft[0]
  const full = draft.length >= MAX_COMPARE_THEMES
  const choices = full ? [] : themeChoices(catalog, base, search, false)
    .filter(c => !draft.some(t => t.id === c.theme.id))
  const term = search.toLowerCase().replace(/\s+/g, '')
  const content = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {draft.map((t, i) => (
          <button key={t.id} type="button" className="tc-chip" aria-label={t.name + ' 선택 해제'}
            onClick={() => { setDraft(draft.filter(item => item.id !== t.id)); setLimit(25) }}>
            <LineKey index={i} />{t.name}<X size={15} className="shrink-0" aria-hidden />
          </button>
        ))}
        {draft.length > 1 && (
          <button type="button" className="ml-auto min-h-10 px-2 text-sm text-slate-400 hover:text-white"
            onClick={() => { setDraft([]); setSearch(''); setLimit(25) }}>초기화</button>
        )}
      </div>
      {full ? <p role="status" className="tc-empty">선택한 테마를 빼면 다른 테마를 추가할 수 있어요.</p> : (
        <>
          <label className="tc-input">
            <Search size={18} aria-hidden />
            <input type="search" value={search} autoComplete="off" placeholder="테마명, 종목명 또는 코드 검색…"
              aria-label="테마명, 종목명 또는 코드 검색" onChange={e => { setSearch(e.target.value); setLimit(25) }} />
          </label>
          <div className="tc-results" key={draft.map(t => t.id).join() + ':' + term}>
            {base && base.symbols.length > 0 && choices[0]?.shared > 0 && !term && (
              <p className="mb-1 mt-2 text-xs text-slate-400">{base.name} 기준 · 공통 종목 많은 순</p>
            )}
            {choices.slice(0, limit).map(({ theme, shared }) => {
              const matched = term && theme.symbols.find(s => s.toLowerCase().includes(term)
                || catalog.stocks[s]?.replace(/\s+/g, '').toLowerCase().includes(term))
              return (
                <button key={theme.id} type="button" className="tc-option"
                  onClick={() => { setDraft([...draft, theme]); setSearch(''); setLimit(25) }}>
                  <span className="min-w-0">
                    <span className="block font-medium">{theme.name}</span>
                    {matched && <span className="block text-xs text-slate-400">{catalog.stocks[matched]} · {matched}</span>}
                  </span>
                  {shared > 0 && <span className="ml-auto shrink-0 text-xs text-emerald-300">공통 {shared}종목</span>}
                  <Plus size={18} className="shrink-0 text-slate-400" aria-hidden />
                </button>
              )
            })}
            {choices.length > limit && <button type="button" className="tc-more" onClick={() => setLimit(limit + 25)}>테마 더 보기</button>}
            {!choices.length && <p role="status" className="tc-empty">일치하는 다른 테마가 없어요.</p>}
          </div>
        </>
      )}
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm text-slate-400" role="status">{draft.length} / {MAX_COMPARE_THEMES}개 선택</span>
        <button type="button" className="tc-button tc-primary" onClick={() => onApply(draft)} disabled={draft.length < 2}>
          {draft.length >= 2 ? '비교하기' : draft.length === 1 ? '하나 더 선택해 주세요' : '테마를 선택해 주세요'}
        </button>
      </div>
    </>
  )
  return onCancel ? <ComparisonDialog title="테마 변경" onCancel={onCancel}>{content}</ComparisonDialog>
    : <section aria-label="테마 선택" className="tc-panel tc-sheet mx-auto max-w-xl">{content}</section>
}
