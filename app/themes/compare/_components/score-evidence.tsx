'use client'

import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { FACTOR_KEYS, FACTOR_LABELS, type Period } from '@/lib/tli/comparison-insights'
import { alignScores, type ComparisonData, type ComparisonTheme } from '@/lib/tli/theme-comparison'
import { colors, LineKey, patterns } from './line-key'

const shortDate = (date: string) => date.slice(5).replace('-', '/')
type Mode = '차트' | '날짜별' | '항목별'

export default function ScoreEvidence({ data, themes, end, period, showFactors, driver }: {
  data: ComparisonData
  themes: ComparisonTheme[]
  end: string
  period: Period
  showFactors: boolean
  driver: string | null
}) {
  const [view, setView] = useState<Mode>('차트')
  const mode = !showFactors && view === '항목별' ? '차트' : view
  const options: Mode[] = showFactors ? ['차트', '날짜별', '항목별'] : ['차트', '날짜별']
  const days = alignScores(data.themes, end, period + 1)
  const values = days.flatMap(row => row.values.filter((n): n is number => n != null))
  const low = Math.max(0, Math.min(...values) - 3)
  const high = Math.min(100, Math.max(...values) + 3)
  const factors = mode === '항목별'
  const adjusted = data.themes.some(t => t.adjustment)
  const rows = factors
    ? [
        ...FACTOR_KEYS.map(key => ({ label: FACTOR_LABELS[key], values: data.themes.map(t => t.factors?.[key]) })),
        ...(adjusted ? [{ label: '최근 흐름 보정', values: data.themes.map(t => t.adjustment) }] : []),
      ]
    : [...days].reverse().map(d => ({ label: shortDate(d.date), values: d.values }))

  return (
    <div className="tc-evidence">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" className="tc-segment" aria-label="점수 상세 보기">
          {options.map(o => <button type="button" key={o} aria-pressed={mode === o} onClick={() => setView(o)}>{o}</button>)}
        </div>
        <span className="text-xs text-slate-400">{!factors && days[0].date + ' – '}{end}</span>
      </div>
      {mode === '차트' ? (
        !values.length ? <p className="tc-empty">이 기간에 기록된 점수가 없어요.</p> : (
          <>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300 sm:text-sm">
              {themes.map((t, i) => (
                <li key={t.id} className="flex items-center gap-2">
                  <svg width="22" height="8" aria-hidden className="shrink-0">
                    <path d="M0,4H22" stroke={colors[i]} strokeWidth="2" strokeDasharray={patterns[i]} />
                  </svg>
                  {t.name}
                </li>
              ))}
            </ul>
            <div aria-hidden className="h-52 min-w-0 sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={days} margin={{ top: 10, bottom: 0, left: 0, right: 16 }}>
                  <CartesianGrid vertical={false} stroke="#334155" strokeDasharray="3 4" />
                  <XAxis dataKey="date" tickFormatter={shortDate} fontSize={12} stroke="#94a3b8" minTickGap={16}
                    interval="preserveStartEnd" tickLine={false} axisLine={false} />
                  <YAxis domain={[low, high]} allowDecimals={false} width={32} fontSize={12} stroke="#94a3b8"
                    tickCount={5} tickLine={false} axisLine={false} />
                  <Tooltip isAnimationActive={false} contentStyle={{ background: '#020617', border: '1px solid #334155',
                    borderRadius: 12, maxWidth: '65vw', whiteSpace: 'normal', fontSize: 12 }} />
                  {themes.map((t, i) => (
                    <Line key={t.id} name={t.name} dataKey={`values[${i}]`} type="linear" stroke={colors[i]}
                      strokeDasharray={patterns[i]} strokeWidth={2} dot={{ r: 2.5, strokeWidth: 0, fill: colors[i] }}
                      activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            {values.length !== days.length * themes.length && (
              <p className="text-xs text-slate-400">선이 끊긴 날은 기록이 없어요.</p>
            )}
          </>
        )
      ) : (
        <>
          {factors && driver && <p className="text-sm text-slate-200">{driver}</p>}
          <div className="tc-table" tabIndex={0} role="region" aria-label={mode + ' 종합점수'}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{factors ? '항목' : '날짜'}</th>
                  {themes.map((t, i) => <th scope="col" key={t.id}>
                    <div className="flex items-center justify-end gap-1.5"><LineKey index={i} />{t.name}</div>
                  </th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ label, values }) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {values.map((n, i) => <td key={themes[i].id}>{n == null ? '—' : (label === '최근 흐름 보정' && n > 0 ? '+' : '') + n + '점'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {factors && <p className="text-xs text-slate-400">
            {adjusted ? '네 항목의 합에 최근 흐름을 반영해 종합점수를 계산해요. ' : ''}
            반올림으로 합계가 다를 수 있어요.
          </p>}
        </>
      )}
    </div>
  )
}
