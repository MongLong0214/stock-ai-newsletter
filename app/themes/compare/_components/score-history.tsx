'use client'

import { lazy, Suspense, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowUpRight, ChevronDown } from 'lucide-react'
import { compareScores, type Period } from '@/lib/tli/comparison-insights'
import type { ComparisonData, ComparisonTheme } from '@/lib/tli/theme-comparison'
import { colors, LineKey } from './line-key'

const ScoreEvidence = lazy(() => import('./score-evidence'))
const spans = [7, 14, 30] as const
const dates = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const dateText = (date: string) => dates.format(new Date(date + 'T00:00:00Z'))

export function ScoreHistory({ data, themes, period, onPeriod }: {
  data: ComparisonData
  themes: ComparisonTheme[]
  period: Period
  onPeriod: (d: Period) => void
}) {
  const [open, setOpen] = useState(false)
  const summary = compareScores(themes, data, period)
  const hasScores = data.themes.some(s => s.history.length)
  const showFactors = Boolean(summary.asOf && data.themes.every(t => t.factors))
  const missing = summary.rows.filter(r => r.delta == null).length
  const note = summary.asOf && missing
    ? missing === summary.rows.length ? `${period}일 전 기록이 없어요.` : `${period}일 전 기록이 있는 테마만 변화를 표시했어요.`
    : summary.change ?? summary.driver
  return (
    <section aria-labelledby="tc-scores" className="tc-panel tc-overview">
      <div className="tc-section">
        <div className="tc-section-top">
          <h2 id="tc-scores" className="tc-label">
            <Activity size={18} aria-hidden />종합점수
            {summary.asOf && <time dateTime={summary.asOf} className="tc-date">{dateText(summary.asOf)} 기준</time>}
          </h2>
          {hasScores && (
            <div className="tc-segment" role="group" aria-label="이전 점수와 비교할 기간">
              {spans.map(d => <button key={d} type="button" aria-pressed={period === d} onClick={() => onPeriod(d)}
                aria-label={d + '일 전 대비'}>{d === 30 ? '30일' : d / 7 + '주'}</button>)}
            </div>
          )}
        </div>
        <div className="tc-split">
          <div aria-live="polite" aria-atomic="true">
            <p className="tc-headline">
              {summary.headline.split(/(\d+점)/).map((part, i) => i % 2 ? <em key={i}>{part}</em> : part)}
            </p>
            {note && <p className="tc-sub">{note}</p>}
          </div>
          <ul className="tc-ranking" aria-label={'종합점수와 ' + period + '일 전 대비 변화'}>
            {summary.rows.map(({ index, series, delta }) => (
              <li key={series.id}>
                <Link className="tc-score-row" href={`/themes/${series.id}`} prefetch={false}>
                  <span className="tc-score-name">
                    <LineKey index={index} />
                    <span>{themes[index].name.split(/(?=\()/).map((part, i) =>
                      i === 0 ? part : <span key={i} className="inline-block">{part}</span>)}</span>
                    <ArrowUpRight className="shrink-0 text-slate-500" size={14} aria-hidden />
                  </span>
                  {!summary.asOf && series.asOf && <span className="text-xs text-slate-400">{dateText(series.asOf)}</span>}
                  {series.score == null ? <span className="text-sm text-slate-400">기록 없음</span> : (
                    <>
                      <strong className="tc-score">{series.score}<span>점</span></strong>
                      {summary.asOf && (
                        <span className="tc-delta" data-direction={delta == null ? 'none' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}>
                          <span className="sr-only">{period}일 전 대비 </span>
                          {delta == null ? '—' : delta === 0 ? '유지' : (delta > 0 ? '+' : '−') + Math.abs(delta)}
                        </span>
                      )}
                    </>
                  )}
                </Link>
                {series.score != null && summary.asOf && (
                  <div className="tc-track" aria-hidden>
                    <div style={{ width: series.score + '%', background: colors[index] }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {hasScores && (
        <>
          <button type="button" className="tc-toggle" aria-expanded={open} aria-controls="tc-evidence" onClick={() => setOpen(!open)}>
            {open ? '접기' : '점수 상세 보기'} <ChevronDown size={16} aria-hidden />
          </button>
          <div id="tc-evidence" hidden={!open}>
            {open && (
              <Suspense fallback={<p role="status" className="p-5 text-center text-sm text-slate-400">점수를 불러오고 있어요</p>}>
                <ScoreEvidence data={data} themes={themes} end={summary.asOf ?? data.through} period={period} showFactors={showFactors}
                  driver={note === summary.driver ? null : summary.driver} />
              </Suspense>
            )}
          </div>
        </>
      )}
    </section>
  )
}
