/** Exploratory weekly diagnostic, never an episode peak or a public forecast. */
import { toBrierError } from '@/lib/tli/eval/metrics'
import { studyWalkForwardSchedule } from '@/lib/tli/eval/walk-forward'
import { formatKSTDateFromTimestamp } from '@/lib/tli/date-utils'
import { getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import type { PrecisionPanel } from './evaluate-interest-precision'
import { validatePrecisionPanel } from './evaluate-interest-precision'

export type WeeklyPath = {
  dates: readonly string[]
  values: readonly number[]
  availableAt: string
}

export type PathPanel = Omit<PrecisionPanel, 'samples'> & {
  samples: readonly (PrecisionPanel['samples'][number] & { path: WeeklyPath | null; gLogRatio: number })[]
}
type History = { id: string; date: string; theme: string; shape: number[] }
type Outcome = { end: string; availableAt: number; label: boolean; labelAt: number; peak: number; shape: (number[] | null)[] }
type Metric = 'd5' | 'd10' | 'd20' | 'peakWithin2'
type Pair = { date: string; matched: number; control: number }
const horizons = [5, 10, 20] as const
const k = 5

function unit(a: readonly number[]) {
  const mean = a.reduce((s, x) => s + x, 0) / a.length
  const centered = a.map(x => x - mean)
  const norm = Math.sqrt(centered.reduce((s, x) => s + x * x, 0))
  return norm && a.some(x => x !== a[0]) ? centered.map(x => x / norm) : null
}

function dot(a: number[], b: number[]) {
  let value = 0
  for (let i = 0; i < a.length; i++) value += a[i] * b[i]
  return value
}

// Ranking never receives a candidate's subsequent values or a query's outcome.
function select(query: History, past: History[]) {
  const scored = past.filter(h => h.theme !== query.theme)
    .map(h => ({ h, score: dot(query.shape, h.shape) }))
    .sort((a, b) => b.score - a.score || a.h.id.localeCompare(b.h.id))
  const themes = new Set<string>()
  const dates = new Set<string>()
  const picks: History[] = []
  for (const { h } of scored) {
    if (themes.has(h.theme) || dates.has(h.date)) continue
    themes.add(h.theme)
    dates.add(h.date)
    picks.push(h)
    if (picks.length === k) break
  }
  return picks
}

// Is choosing five similar shapes any more informative for the actual 5-day event
// than choosing the same historical weeks? The query outcome is absent from this function.
function historicalRate(
  query: History, picks: History[], peers: Map<string, History[]>, actual: Map<string, Outcome>, cutoff: number,
) {
  if (picks.length !== k) return null
  let hits = 0
  let expected = 0
  let variance = 0
  for (const pick of picks) {
    const chosen = actual.get(pick.id)!
    if (!(chosen.labelAt <= cutoff)) return null
    const pool = peers.get(pick.date)!.filter(other => other.theme !== query.theme)
      .map(other => actual.get(other.id)!).filter(other => other.labelAt <= cutoff)
    if (!pool.length) return null
    hits += Number(chosen.label)
    const rate = pool.filter(x => x.label).length / pool.length
    expected += rate
    variance += rate * (1 - rate)
  }
  // Apply the same Jeffreys smoothing to both sets of five. With independent draws per date
  // E[(p-Y)^2] = (E[p]-Y)^2 + Var(p), so the reference needs no random seed.
  return {
    matched: (hits + 0.5) / (k + 1), sameDates: (expected + 0.5) / (k + 1),
    drawVariance: variance / ((k + 1) ** 2),
  }
}

type EventLoss = {
  date: string; matched: number; sameDates: number; drawVariance: number; y: boolean
}

function summarizeEventLoss(rows: EventLoss[]) {
  if (!rows.length) return null
  const mean = (get: (row: EventLoss) => number) => rows.reduce((sum, row) => sum + get(row), 0) / rows.length
  const loss = (r: EventLoss) => toBrierError(r.matched, r.y)
  const reference = (r: EventLoss) => toBrierError(r.sameDates, r.y)
  const weekly = new Map<string, number>()
  for (const r of rows) weekly.set(r.date, (weekly.get(r.date) ?? 0) + reference(r) + r.drawVariance - loss(r))
  return {
    n: rows.length, weeks: weekly.size, improvedWeeks: [...weekly.values()].filter(v => v > 0).length,
    positives: rows.filter(r => r.y).length, matchedMean: mean(r => r.matched), sameDatesMean: mean(r => r.sameDates),
    matchedBrier: mean(loss), sameDatesBrier: mean(reference), randomFiveBrier: mean(r => reference(r) + r.drawVariance),
  }
}

function record(
  query: History, picks: History[], peers: Map<string, History[]>,
  actual: Map<string, Outcome>, metrics: Record<Metric, Pair[]>,
) {
  const target = actual.get(query.id)!
  const matched = picks.map(t => actual.get(t.id)!)
  const controls = picks.map(t => peers.get(t.date)!.filter(h => h.theme !== query.theme).map(h => actual.get(h.id)!))
  for (const [i, horizon] of horizons.entries()) {
    const y = target.shape[i]
    if (!y || matched.some(p => !p.shape[i])) continue
    const expected = controls.map(group => {
      const valid = group.filter(c => c.shape[i])
      return valid.reduce((sum, c) => sum + dot(c.shape[i]!, y), 0) / valid.length
    })
    metrics[`d${horizon}`].push({
      date: query.date,
      matched: matched.reduce((sum, t) => sum + dot(t.shape[i]!, y), 0) / k,
      control: expected.reduce((sum, x) => sum + x, 0) / k,
    })
  }
  // Independent uniform draw of one other theme per selected date. The date mix is held constant.
  const hits = (other: Outcome) => Math.abs(other.peak - target.peak) <= 2
  metrics.peakWithin2.push({
    date: query.date,
    matched: Number(matched.some(hits)),
    control: 1 - controls.reduce((p, group) => p * (1 - group.filter(hits).length / group.length), 1),
  })
}

function summarize(pairs: Pair[]) {
  if (!pairs.length) return null
  const dates = new Map<string, number>()
  for (const p of pairs) dates.set(p.date, (dates.get(p.date) ?? 0) + p.matched - p.control)
  const matched = pairs.reduce((s, p) => s + p.matched, 0) / pairs.length
  const control = pairs.reduce((s, p) => s + p.control, 0) / pairs.length
  return {
    n: pairs.length, weeks: dates.size, positiveWeeks: [...dates.values()].filter(v => v > 0).length,
    matched, control, delta: matched - control,
  }
}

export function replayWeeklyPaths(panel: PathPanel) {
  const byDate = validatePrecisionPanel(panel)
  const dates = [...byDate.keys()].sort()
  const tests = new Set(dates.slice(studyWalkForwardSchedule(dates).initialTrainOriginCount))
  const eventLosses: EventLoss[] = []
  const past: History[] = []
  const actual = new Map<string, Outcome>()
  const measures: Record<Metric, Pair[]> = { d5: [], d10: [], d20: [], peakWithin2: [] }
  const weeks = dates.map(date => {
    const cutoff = Date.parse(byDate.get(date)!.forecastCutoff)
    const peers = new Map<string, History[]>()
    const pool = past.filter(h => {
      const outcome = actual.get(h.id)
      if (!outcome || outcome.end >= date || outcome.availableAt > cutoff
        || !byDate.get(h.date)!.decisions.findLast(d => Date.parse(d.evaluatedAt) <= cutoff)?.eligible) return false
      const list = peers.get(h.date) ?? []
      list.push(h)
      peers.set(h.date, list)
      return true
    })
    const expected = getKoreanTradingDateWindow({ baseDate: date, startOffset: 1, endOffset: 20 })
    const end = expected[19]
    const group = panel.samples.filter(s => s.baseDate === date)
    let eligible = 0
    let usable = 0
    let scored = 0
    for (const s of group) {
      const shape = unit(s.normalized)
      if (!shape) continue
      const h = { id: date + '|' + s.themeId, date, theme: s.themeId, shape }
      const picks = peers.size < k ? [] : select(h, pool)
      if (picks.length === k) eligible++
      // Do not require a 20-day outcome on the query for a 5-day diagnostic.
      if (tests.has(date)) {
        const rate = historicalRate(h, picks, peers, actual, cutoff)
        if (rate) eventLosses.push({ date, ...rate, y: s.label })
      }
      if (!s.path) continue
      const { dates, values, availableAt } = s.path
      if (dates.join() !== expected.join() || values.length !== 20
        || !values.every(v => Number.isFinite(v) && v >= 0 && v <= 100)
        || !Number.isFinite(Date.parse(availableAt)) || (formatKSTDateFromTimestamp(availableAt) ?? '') < end) {
        throw new Error('weekly path does not match T+1..20')
      }
      if (!unit(values)) continue
      actual.set(h.id, {
        end, availableAt: Date.parse(availableAt), label: s.label, labelAt: Date.parse(s.availableAt),
        peak: values.indexOf(Math.max(...values)),
        shape: horizons.map(n => unit(values.slice(0, n))),
      })
      past.push(h)
      usable++
      if (picks.length < k) continue
      record(h, picks, peers, actual, measures)
      scored++
    }
    return { date, end, rows: group.length, usable, trainingDates: peers.size, trainingExamples: pool.length, eligible, scored }
  })
  return {
    purpose: 'weekly-path-diagnostic-only' as const, k, weeks,
    d5: summarize(measures.d5), d10: summarize(measures.d10), d20: summarize(measures.d20),
    peakWithin2: summarize(measures.peakWithin2), interest5: summarizeEventLoss(eventLosses),
  }
}
