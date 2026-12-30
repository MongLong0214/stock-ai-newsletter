import { describe, expect, it } from 'vitest'
import { attentionBrief, type AttentionMetric } from '../attention-brief'
import { addKoreanTradingDays, getKoreanTradingDateWindow } from '../trading-calendar'

const today = '2026-12-30'
const previous = addKoreanTradingDays(today, -1)
function data(...groups: (number[] | number)[]) {
  const values = groups.flatMap(x => typeof x === 'number' ? Array<number>(5).fill(x) : x)
  const dates = getKoreanTradingDateWindow({ baseDate: previous, startOffset: 1 - values.length, endOffset: 0 })
  return dates.map((time, i): AttentionMetric => ({ time, normalized: values[i], anchor_scaled_value: values[i] / 10 }))
}
const read = (rows: AttentionMetric[]) => attentionBrief(rows, today, 1)
const history = [10, 20, 10, 20, 10, 20, 10, 20, 10, 20, 10]

describe('same-theme attention brief', () => {
  it.each([[11, 'up'], [10.999, 'level'], [10, 'level'], [9.001, 'level'], [9, 'down'], [0, 'down']] as const)(
    'compares five consecutive trading sessions, including the ±10%% boundary (%s)', (last, direction) => {
      const rows = data(10, last)
      expect(rows.slice(-5).map(r => r.time.slice(5))).toEqual(['12-22', '12-23', '12-24', '12-28', '12-29'])
      expect(read(rows.reverse())).toMatchObject({ date: previous, direction, history: null, previous: null })
    })

  it('distinguishes reversals, one-off spikes and the most recent three sessions', () => {
    expect(read(data(20, 10, [20, 20, 12, 12, 12]))).toMatchObject({
      direction: 'up', previous: 'down', recent: 'down', spike: false,
    })
    expect(read(data(10, [6, 6, 5, 5, 60]))?.spike).toBe(true)
    expect(read(data(10, [12, 12, 12, 12, 60]))?.spike).toBe(false)
    expect(read(data(10, [20, 20, 15, 14, 25]))?.reversal).toBe('up')
    expect(read(data(10, [20, 20, 25, 26, 15]))?.reversal).toBe('down')
    expect(read(data(10, [20, 20, 19, 15, 25]))?.reversal).toBeNull()
    expect(read(data(10, [0, 0, 25, 25, 25]))?.recent).toBeNull()
  })

  it('uses disjoint subsequent blocks and never counts either current period', () => {
    const rows = data(...history, 10, 20)
    const brief = read(rows)
    expect(brief?.history).toEqual({ first: rows[10].time, last: rows.at(-11)!.time, up: 0, down: 5, level: 0, total: 5 })
    expect(read(rows.slice(5))?.history).toBeNull()
    // Old normalized values are measured on other scales, and must be irrelevant to historical counts.
    expect(read(rows.map((r, i) => i < 50 ? { ...r, normalized: 0 } : r))).toEqual(brief)
    expect(read(rows.map(r => ({ ...r, anchor_scaled_value: r.anchor_scaled_value! * 100 })))?.history).toEqual(brief?.history)
  })

  it('omits history with an anchor gap, disagreement or an invalid epoch', () => {
    const rows = data(...history, 10, 20)
    expect(read(rows.map((r, i) => i === 9 ? { ...r, anchor_scaled_value: null } : r))?.history).toBeNull()
    expect(read(rows.map((r, i) => i >= rows.length - 5 ? { ...r, anchor_scaled_value: 0.7 } : r))?.history).toBeNull()
    expect(attentionBrief(rows, today, 2)).toBeNull()
    expect(attentionBrief(rows, 'bad', 1)).toBeNull()
  })

  it('does not bridge a gap, a stale end, a zero denominator or an ambiguous day', () => {
    const rows = data(10, 10, 20)
    expect(read(data(0, 20))).toBeNull()
    expect(read(rows.slice(0, -1))).toBeNull()
    expect(read(rows.filter((_, i) => i !== 8))).toBeNull()
    expect(read([...rows, rows[7]])).toBeNull()
    for (const normalized of [NaN, null, -1, Infinity, 100.01]) {
      expect(read([...rows.slice(0, -1), { ...rows.at(-1)!, normalized }])).toBeNull()
    }
    const future = [today, '2026-12-31', '2026-12-25'].map(time => ({ ...rows[1], time, normalized: 99 }))
    expect(read([...future, ...rows])).toEqual(read(rows))
  })
})
