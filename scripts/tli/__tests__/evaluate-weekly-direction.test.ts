import { describe, expect, it } from 'vitest'
import { outcomeDirection, replayWeeklyDirection } from '../research/evaluate-weekly-direction'
import { loadWeeklyPanel } from '../research/weekly-replay-source'
import { synthetic } from './weekly-replay-fixture'

async function fixture() {
  const { replay, read } = synthetic()
  const { panel } = await loadWeeklyPanel(replay, read)
  const samples = panel.samples.map((s, i) => {
    const signal = i % 3 - 1
    const normalized = Array.from({ length: 20 }, (_, j) => j < 15 ? 10 : 10 + 2 * signal)
    return { ...s, normalized, label: signal > 0, gLogRatio: Math.log(1 + 0.2 * signal) }
  })
  return { ...panel, samples }
}

describe('three-way attention replay', () => {
  it.each([
    [true, 1.1, 'up'], [false, 1.099999, 'level'], [false, 1, 'level'], [false, 0.900001, 'level'],
    [false, 0.9, 'down'], [false, 0.4, 'down'],
  ] as const)('splits the remaining outcomes at the lower boundary (%s, %s)', (up, ratio, expected) => {
    expect(outcomeDirection(up, Math.log(ratio))).toBe(expected)
  })

  it('fails on non-finite, contradictory or unbounded ground truth', () => {
    for (const g of [NaN, Infinity, -2, 0.5]) expect(() => outcomeDirection(false, g)).toThrow()
    expect(() => outcomeDirection(true, -0.5)).toThrow()
  })

  it('compares proper three-class scores with the same historical base rates on future weeks', async () => {
    const panel = await fixture()
    const report = replayWeeklyDirection(panel)
    expect(report.counts).toEqual({ up: 16, level: 16, down: 16 })
    expect(report.transitions.level).toEqual({ up: 0, level: 16, down: 0 })
    expect(report.prior).toBeCloseTo(2 / 3)
    expect(report.conditional).toBeLessThan(0.1)
    expect(report.improvedWeeks).toBe(4)
    expect(JSON.stringify(report)).not.toMatch(/themeId|features|availableAt|gLogRatio/)
    const reversed = panel.samples.map(s => s.baseDate < report.folds[0].date ? s
      : { ...s, label: s.gLogRatio < 0, gLogRatio: -s.gLogRatio })
    const result = replayWeeklyDirection({ ...panel, samples: reversed })
    expect(result.folds[0].conditional).toBeGreaterThan(result.folds[0].prior)
  })

  it('excludes immature outcomes and falls back to the prior if comparison is undefined', async () => {
    const panel = await fixture()
    const late = panel.samples.map(s => ({ ...s, availableAt: '2028-01-05T09:00:00.000Z' }))
    expect(() => replayWeeklyDirection({ ...panel, samples: late })).toThrow('insufficient mature')
    const samples = panel.samples.map(s => ({ ...s, normalized: Array(20).fill(0) }))
    const report = replayWeeklyDirection({ ...panel, samples })
    expect(report.transitions.unknown).toEqual(report.counts)
    expect(report.conditional).toEqual(report.prior)
    expect(report.improvedWeeks).toBe(0)
  })
})
