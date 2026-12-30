'use client'

import { useState } from 'react'
import { ChevronRight, Layers, Search } from 'lucide-react'
import { describeComposition } from '@/lib/tli/comparison-insights'
import { stockMemberships, type ComparisonCatalog, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { ComparisonDialog } from './comparison-dialog'
import { LineKey } from './line-key'

type Stock = ReturnType<typeof stockMemberships>[number]
type Group = { id: string; label: string; list: Stock[]; index?: number }

function groupsFor(themes: ComparisonTheme[], members: Stock[], summary: ReturnType<typeof describeComposition>) {
  const groups: Group[] = [{ id: 'any', label: '전체 종목', list: members }]
  const { names, incomplete, shared, common } = summary
  if (incomplete) return groups
  if (common && common < members.length) {
    groups.push({ id: 'all', label: themes.length === 2 ? '두 테마 공통' : '모든 테마 공통',
      list: members.filter(s => s.indexes.length === themes.length) })
  }
  if (themes.length > 2 && shared > common && shared < members.length) {
    groups.push({ id: 'shared', label: '두 곳 이상 공통', list: members.filter(s => s.indexes.length >= 2) })
  }
  themes.forEach((_, i) => {
    if (summary.only[i]) groups.push({ id: 'only-' + i, label: names[i] + '에만', index: i,
      list: members.filter(s => s.indexes.length === 1 && s.indexes[0] === i) })
  })
  if (themes.length > 2) {
    themes.forEach((_, i) => {
      for (let j = i + 1; j < themes.length; j++) {
        const list = members.filter(s => s.indexes.includes(i) && s.indexes.includes(j))
        if (list.length > common) groups.push({ id: 'pair-' + i + '-' + j, label: names[i] + ' + ' + names[j], list })
      }
    })
  }
  return groups
}

function StockFinder({ groups, initial, names, onCancel }: {
  groups: Group[]
  initial: string
  names: string[]
  onCancel: () => void
}) {
  const [filter, setFilter] = useState(initial)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(30)
  const group = groups.find(g => g.id === filter) ?? groups[0]
  const term = query.toLowerCase().replace(/\s+/g, '')
  const rows = group.list.filter(s => !term || s.symbol.toLowerCase().includes(term)
    || s.name.toLowerCase().replace(/\s+/g, '').includes(term))
  const showNames = group.id === 'any' || group.id === 'shared' || group.id.startsWith('pair-')

  return (
    <ComparisonDialog title="구성 종목" onCancel={onCancel}>
      <label className="tc-input">
        <Search size={18} aria-hidden />
        <input type="search" value={query} placeholder="종목명 또는 코드 검색…" autoComplete="off" aria-label="종목명 또는 코드 검색"
          onChange={e => { setQuery(e.target.value); setLimit(30) }} />
      </label>
      <div className="flex items-center justify-between gap-3">
        {groups.length > 1 && (
          <select aria-label="종목 포함 조건" className="tc-select" value={group.id}
            onChange={e => { setFilter(e.target.value); setLimit(30) }}>
            {groups.map(g => <option key={g.id} value={g.id}>{g.label} ({g.list.length})</option>)}
          </select>
        )}
        <span role="status" className={term || groups.length === 1 ? 'shrink-0 text-sm text-slate-400' : 'sr-only'}>
          {term && '검색 결과 '}{rows.length}종목
        </span>
      </div>
      <div className="tc-results" key={group.id + ':' + term}>
        <ul aria-label="종목별 포함 테마">
          {rows.slice(0, limit).map(({ symbol, name, indexes }) => (
            <li key={symbol} className="tc-stock">
              <span className="min-w-0 font-medium">{name}<span className="ml-2 text-xs text-slate-400">{symbol}</span></span>
              {showNames && (
                <span className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs text-slate-300">
                  {indexes.map(i => <span key={i} className="flex items-center gap-1"><LineKey index={i} />{names[i]}</span>)}
                </span>
              )}
            </li>
          ))}
        </ul>
        {!rows.length && <p className="tc-empty">일치하는 종목이 없어요.</p>}
        {rows.length > limit && <button type="button" className="tc-more" onClick={() => setLimit(limit + 30)}>종목 더 보기</button>}
      </div>
    </ComparisonDialog>
  )
}

export function StockIntersection({ themes, stocks }: { themes: ComparisonTheme[]; stocks: ComparisonCatalog['stocks'] }) {
  const [filter, setFilter] = useState<string | null>(null)
  const members = stockMemberships(themes, stocks)
  const summary = describeComposition(themes, members)
  const groups = groupsFor(themes, members, summary)
  const previews = groups.slice(1).filter(g => !g.id.startsWith('pair-') && g.id !== 'shared')
  const shared = groups.find(g => g.id === 'shared')
  if (previews.length < 2 && shared) previews.push(shared)
  if (!previews.length && members.length) previews.push(groups[0])

  return (
    <section aria-labelledby="tc-members" className="tc-panel tc-section">
      <div className="tc-section-top">
        <h2 id="tc-members" className="tc-label"><Layers size={18} aria-hidden />종목 구성</h2>
        {groups.length > 1 && (
          <button type="button" className="tc-find" aria-haspopup="dialog" onClick={() => setFilter('any')}>
            <Search size={16} aria-hidden /> 전체 검색
          </button>
        )}
      </div>
      <div className="tc-split">
        <div>
          <p className="tc-headline tc-composition">
            {summary.headline.split(/(\d+종목)/).map((part, i) => i % 2 ? <span className="whitespace-nowrap" key={i}>{part}</span> : part)}
          </p>
          {summary.detail && <p className="tc-sub">{summary.detail}</p>}
        </div>
        {previews.length > 0 && (
          <div className="tc-previews">
            {previews.map(g => (
              <button type="button" key={g.id} className="tc-preview" aria-haspopup="dialog" onClick={() => setFilter(g.id)}>
                <span className="flex items-center gap-2 font-medium text-slate-100">
                  {g.index === undefined ? <Layers size={15} className="shrink-0 text-slate-400" aria-hidden /> : <LineKey index={g.index} />}
                  {g.label}
                </span>
                <span className="tc-examples text-slate-400">
                  {g.list[0].name}
                  {g.list.length === 2 ? ', ' + g.list[1].name : g.list.length > 2 && (
                    <><span className="tc-second">, {g.list[1].name}</span> 등</>
                  )}
                </span>
                <ChevronRight size={17} aria-hidden className="shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        )}
      </div>
      {filter && (
        <StockFinder groups={groups} initial={filter} names={summary.names} onCancel={() => setFilter(null)} />
      )}
    </section>
  )
}
