'use client'

import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { GlassCard } from '@/components/tli/glass-card'
import { alignScores, type ComparisonData, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { colors, LineKey } from './line-key'

const spans = [7, 14, 30] as const
const shortDate = (date: string) => date.slice(5).replace('-', '/')

export function ScoreHistory({ data, themes }: { data: ComparisonData; themes: ComparisonTheme[] }) {
  const [span, setSpan] = useState<typeof spans[number]>(30)
  const rows = alignScores(data.themes, data.through, span)
  const hasPoints = rows.some(row => row.values.some(v => v !== null))

  return (
    <GlassCard className="min-w-0 space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">종합점수 추이</h2>
        <div className="flex rounded-xl bg-black/40 p-1" role="group" aria-label="표시 기간">
          {spans.map(d => (
            <button type="button" key={d} onClick={() => setSpan(d)} aria-pressed={span === d}
              className={`min-h-9 rounded-lg px-3 text-sm ${span === d ? 'bg-emerald-400/15 font-semibold text-emerald-300' : 'text-slate-300 hover:text-white'}`}>
              {d}일
            </button>
          ))}
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300 sm:text-sm">
        {themes.map((t, i) => (
          <li key={t.id} className="flex items-center gap-2">
            <LineKey index={i} />{t.name}
            {!rows.some(r => r.values[i] !== null) && <span className="text-amber-200">관측 없음</span>}
          </li>
        ))}
      </ul>
      {hasPoints ? (
        <div aria-hidden className="h-60 w-full min-w-0 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 10, bottom: 0, left: 0, right: 16 }}>
              <CartesianGrid vertical={false} stroke="#334155" strokeDasharray="3 4" />
              <XAxis dataKey="date" tickFormatter={shortDate} fontSize={11} stroke="#94a3b8" minTickGap={16} interval="preserveStartEnd" />
              <YAxis domain={[0, 100]} width={32} fontSize={11} stroke="#94a3b8" tickCount={5} />
              <Tooltip contentStyle={{ backgroundColor: '#020617', border: '1px solid #334155', borderRadius: 12, maxWidth: '65vw', fontSize: 12 }} />
              {themes.map((theme, i) => (
                <Line key={theme.id} name={theme.name} dataKey={`values[${i}]`} type="linear" stroke={colors[i]} strokeWidth={2}
                  dot={{ r: 2.5, strokeWidth: 0, fill: colors[i] }} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="py-10 text-center text-sm text-slate-400">이 기간에는 관측된 점수가 없습니다.</p>}
      <p className="text-xs leading-relaxed text-slate-400">
        {rows[0].date} ~ {data.through} (한국 시간) · 기록이 없는 날은 비워 둡니다. 점수는 수익률이 아닙니다.
      </p>
      <details>
        <summary className="w-fit cursor-pointer text-sm text-emerald-300">날짜별 점수 표 보기</summary>
        <div className="mt-3 max-h-72 overflow-auto">
          <table className="w-full text-right text-xs tabular-nums text-slate-200">
            <thead className="sticky top-0 bg-slate-950">
              <tr><th scope="col" className="p-2 text-left">날짜</th>
                {themes.map(t => <th key={t.id} scope="col" className="min-w-24 break-keep p-2">{t.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map(({ date, values }) => (
                <tr key={date} className="border-b border-slate-700/50">
                  <th scope="row" className="whitespace-nowrap p-2 text-left font-normal text-slate-400">{date}</th>
                  {values.map((value, i) => <td className="p-2" key={themes[i].id}>{value ?? '—'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </GlassCard>
  )
}
