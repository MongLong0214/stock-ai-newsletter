import { isCalendarDay } from './date-utils'
import { addKoreanTradingDays, getKoreanTradingDatesBetween } from './trading-calendar'
import { offsetDate } from './theme-comparison'

export type AttentionDirection = 'up' | 'level' | 'down'
export type AttentionMetric = { time: string; normalized: number | null; anchor_scaled_value: number | null }
export type AttentionHistory = Record<AttentionDirection, number> & { total: number; first: string; last: string }
export interface AttentionBrief {
  date: string
  direction: AttentionDirection
  previous: AttentionDirection | null
  changePct: number
  recent: AttentionDirection | null
  reversal: Exclude<AttentionDirection, 'level'> | null
  spike: boolean
  history: AttentionHistory | null
}

export function attentionStart(today: string) {
  // Do not cross the historical scale break. Only one theme is loaded, at most 241 daily rows.
  const first = offsetDate(today, -240)
  return first < '2026-07-27' ? '2026-07-27' : first
}

function change(from: number, to: number): AttentionDirection {
  // Keep the boundary inclusive when decimal point values are added in binary floating point.
  const epsilon = Math.max(from, to) * Number.EPSILON * 16
  return to - from >= 0.1 * from - epsilon ? 'up' : from - to >= 0.1 * from - epsilon ? 'down' : 'level'
}

function block(values: readonly (number | null)[], end: number) {
  if (end < 5) return null
  const days = values.slice(end - 5, end)
  if (days.length !== 5 || days.some(v => v === null)) return null
  const data = days as number[]
  const sum = data.reduce((a, b) => a + b, 0)
  return { sum, data }
}

/** Same theme, same prior direction. Fixed five-session blocks, never picked by their outcome.
 * The response periods do not overlap each other or either of the two current comparison periods. */
function historicalCounts(days: string[], index: (number | null)[], current: AttentionDirection) {
  const history: AttentionHistory = { up: 0, down: 0, level: 0, total: 0, first: '', last: '' }
  const n = days.length
  const previous = block(index, n - 5)
  const latest = block(index, n)
  if (!previous?.sum || !latest?.sum || change(previous.sum, latest.sum) !== current) return null
  for (let end = n - 10; end >= 15; end -= 5) {
    const a = block(index, end - 10)
    const b = block(index, end - 5)
    const c = block(index, end)
    if (!a?.sum || !b?.sum || !c || change(a.sum, b.sum) !== current) continue
    history[change(b.sum, c.sum)]++
    history.total++
    history.first = days[end - 5]
    if (!history.last) history.last = days[end - 1]
  }
  return history.total >= 5 ? history : null
}

/** Descriptive search history only. No model, price, cross-theme match or future observation. */
export function attentionBrief(rows: readonly AttentionMetric[], today: string, keywordEpoch: number): AttentionBrief | null {
  if (keywordEpoch !== 1 || !isCalendarDay(today)) return null
  const date = addKoreanTradingDays(today, -1)
  const days = getKoreanTradingDatesBetween({ startDate: attentionStart(today), endDate: date })
  const byDay = new Map<string, AttentionMetric | null>()
  for (const r of rows) byDay.set(r.time, byDay.has(r.time) ? null : r)
  const series = (key: 'normalized' | 'anchor_scaled_value', dates: string[]) => dates.map(d => {
    const v = byDay.get(d)?.[key]
    if (v == null || !Number.isFinite(v) || v < 0 || (key === 'normalized' && v > 100)) return null
    return v
  })
  // Compare within the recently refreshed 30-calendar-day display window only.
  const from = offsetDate(today, -30)
  const display = series('normalized', days.filter(d => d >= from).slice(-15))
  const n = display.length
  const latest = block(display, n)
  const previous = block(display, n - 5)
  const older = block(display, n - 10)
  if (!previous?.sum || !latest) return null
  const direction = change(previous.sum, latest.sum)
  const rawPct = (latest.sum / previous.sum - 1) * 100
  const changePct = direction === 'level' ? rawPct : Math.sign(rawPct) * Math.max(10, Math.abs(rawPct))
  if (!Number.isFinite(changePct)) return null
  const [one, two, ...lastThree] = latest.data
  const recentMean = lastThree.reduce((a, b) => a + b, 0) / 3
  const firstMean = (one + two) / 2
  // A late reversal can be large enough to invalidate a reading based on the three-day average.
  // Require two consecutive observations on one side of the early mean, then a full crossing.
  const [third, fourth, last] = lastThree
  const reversal = firstMean > 0 && Math.max(third, fourth) <= firstMean * 0.9 && last >= firstMean * 1.1 ? 'up'
    : firstMean > 0 && Math.min(third, fourth) >= firstMean * 1.1 && last <= firstMean * 0.9 ? 'down' : null
  const max = Math.max(...latest.data)
  return {
    date, direction, changePct, reversal,
    previous: older?.sum ? change(older.sum, previous.sum) : null,
    recent: firstMean > 0 ? change(firstMean, recentMean) : null,
    spike: direction === 'up' && max >= latest.sum * 0.5 && (latest.sum - max) / 4 <= previous.sum / 5,
    history: historicalCounts(days, series('anchor_scaled_value', days), direction),
  }
}
