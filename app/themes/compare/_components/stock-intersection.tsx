'use client'

import { useState } from 'react'
import { GlassCard } from '@/components/tli/glass-card'
import { stockMemberships, type ComparisonCatalog, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { LineKey } from './line-key'

export function StockIntersection({ themes, stocks }: { themes: ComparisonTheme[]; stocks: ComparisonCatalog['stocks'] }) {
  const [filter, setFilter] = useState('shared')
  const [query, setQuery] = useState('')
  const members = stockMemberships(themes, stocks)
  const allCount = members.filter(s => s.indexes.length === themes.length).length
  const sharedCount = members.filter(s => s.indexes.length >= 2).length
  const pairs = themes.flatMap((a, i) => themes.slice(i + 1).map((b, j) => ({
    i, j: i + j + 1, key: `${a.id},${b.id}`, label: `${a.name} + ${b.name}`,
  })))
  const pair = pairs.find(p => p.key === filter)
  const term = query.trim().toLowerCase()
  const rows = members.filter(({ indexes, symbol, name }) => {
    if (term && !symbol.toLowerCase().includes(term) && !name.toLowerCase().includes(term)) return false
    if (pair) return indexes.includes(pair.i) && indexes.includes(pair.j)
    if (filter === 'any') return true
    return indexes.length >= (filter === 'all' ? themes.length : 2)
  })
  return (
    <GlassCard className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{filter === 'any' ? '구성 종목' : '공통 종목'} <span aria-live="polite" className="text-emerald-300">{rows.length}개</span></h2>
        <p className="text-xs text-slate-400">현재 구성 기준 · 종목 코드로 집계</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="공통 종목 조건"
          className="min-h-11 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100">
          <option value="shared">{themes.length > 2 ? '둘 이상에 공통' : '두 테마 공통'} ({sharedCount})</option>
          {themes.length > 2 && <option value="all">모든 테마 공통 ({allCount})</option>}
          <option value="any">전체 구성 종목 ({members.length})</option>
          {themes.length > 2 && pairs.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="종목명 또는 코드"
          aria-label="종목명 또는 코드 검색" className="min-h-11 w-full rounded-xl border border-slate-700 bg-black/40 px-3 text-base text-white" />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-300">
        {themes.map((t, i) => <span key={t.id} className="flex items-center gap-2"><LineKey index={i} />{t.name}</span>)}
      </div>
      {rows.length > 0 ? (
        <ul className="max-h-[25rem] divide-y divide-slate-700/50 overflow-y-auto pr-1" aria-label="종목별 포함 테마">
          {rows.map(({ symbol, name, indexes }) => (
            <li key={symbol} className="flex items-center justify-between gap-2 py-3">
              <span className="min-w-0 text-sm">{name} <span className="text-xs text-slate-400">{symbol}</span></span>
              <span className="flex gap-1 sm:gap-2">
                {themes.map((theme, i) => (
                  <span key={theme.id} title={theme.name}>
                    {indexes.includes(i)
                      ? <><LineKey index={i} /><span className="sr-only">{theme.name} 포함</span></>
                      : <span aria-hidden className="inline-flex size-5 items-center justify-center text-slate-600">·</span>}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="py-6 text-center text-sm text-slate-300">{term ? '검색 결과가 없습니다.' : '이 조건에 맞는 종목이 없습니다.'}</p>}
    </GlassCard>
  )
}
