import { describe, expect, it, vi } from 'vitest'
import type { M1FeatureRow } from '@/lib/tli/model/m1'
import { buildScientificM1EvaluationPlan } from '../learn/offline-eval-scientific-m1'
import { replayInterestPrecision } from '../research/evaluate-interest-precision'
import { ScientificM1TrainingError } from '../learn/scientific-m1-fit'
import { rehearseWeeklyM1, weeklyFailure } from '../research/rehearse-weekly-m1'
import { evaluateWeeklyReplay, weeklySummary } from '../research/weekly-evaluation'
import { loadWeeklyPanel } from '../research/weekly-replay-source'
import { synthetic } from './weekly-replay-fixture'

async function fixture(n = 18) {
  const { replay, read } = synthetic(n)
  const input = await loadWeeklyPanel(replay, read)
  const { panel } = input
  const benchmark = replayInterestPrecision(panel)
  return { input, replay, panel, benchmark }
}

describe('disposable M1 fit rehearsal', () => {
  it('reports the failing fit and reason without echoing private Python errors', () => {
    const error = new ScientificM1TrainingError('python_training_failed',
      'rehearsal-2026-11-23: M1 scientific training failed: both outcome classes required. row = PRIVATE')
    expect(weeklyFailure(error)).toBe('python_training_failed rehearsal-2026-11-23 both outcome classes')
    expect(weeklyFailure(new Error('weekly M1 coverage mismatch'))).toBe('weekly M1 coverage mismatch')
    expect(weeklyFailure({})).toBe('unexpected response')
  })

  it('uses only historical features and available outcomes without enabling a candidate', async () => {
    const { input, replay, panel, benchmark } = await fixture()
    expect(() => buildScientificM1EvaluationPlan(replay.study)).toThrow('26 required')
    const predict = vi.fn<(features: M1FeatureRow) => number>(() => 0.5)
    const rehearsal = rehearseWeeklyM1(replay, panel, benchmark, 'unused', fit => {
      const date = fit.trainedAt
      expect(fit.trainingOrigins.every(d => d < date)).toBe(true)
      expect(fit.studyOrigins.map(o => o.originDate)).toEqual(fit.trainingOrigins)
      expect(fit.joinedRows.every(r => r.futureDates.at(-1)! < date && r.labelFinalizedAt < date)).toBe(true)
      expect(fit.dataset.rows).toHaveLength(fit.joinedRows.length)
      expect(fit.innerOof.folds.length).toBeGreaterThanOrEqual(5)
      return predict
    })
    expect(rehearsal).toMatchObject({ purpose: 'training-rehearsal-only', pairs: 48, brier: 0.25 })
    expect(rehearsal.folds).toHaveLength(4)
    expect(predict).toHaveBeenCalledTimes(48)
    for (const [values] of predict.mock.calls) expect(Object.keys(values).sort())
      .toEqual(['abstain', 'missingFlags', 'values'])
    expect(JSON.stringify(rehearsal)).not.toMatch(/themeId|features|artifact|weights|prediction|cycleId/)
    expect(weeklySummary({ ...evaluateWeeklyReplay(replay, input, 'unused'), rehearsal })).toContain('사전 학습 시험 48건')
  })

  it('reproduces the official training rows and inner splits when both are possible', async () => {
    const { replay, panel, benchmark } = await fixture(27)
    const plan = buildScientificM1EvaluationPlan(replay.study)
    let i = 0
    rehearseWeeklyM1(replay, panel, benchmark, 'unused', fit => {
      const fold = plan.outerFolds[i++]
      expect(fit.trainedAt).toBe(fold.testOrigin.originDate)
      expect(fit.dataset).toEqual(fold.trainingDataset)
      expect(fit.innerOof).toEqual(fold.innerOof)
      return () => 0.5
    })
    expect(i).toBe(13)
  })

  it('refuses a different label, missing pair, incomplete prediction or schedule drift', async () => {
    const { replay, panel, benchmark } = await fixture()
    const fit = vi.fn(() => () => NaN)
    for (const delta of [
      { samples: panel.samples.slice(1) },
      { samples: panel.samples.map((s, i) => i ? s : { ...s, label: !s.label }) },
    ]) {
      expect(() => rehearseWeeklyM1(replay, { ...panel, ...delta }, benchmark, 'unused', fit)).toThrow('paired row')
    }
    expect(() => rehearseWeeklyM1(replay, panel, { ...benchmark, folds: benchmark.folds.slice(1) }, 'unused', fit))
      .toThrow('schedule mismatch')
    expect(fit).not.toHaveBeenCalled()
    expect(() => rehearseWeeklyM1(replay, panel, benchmark, 'unused', fit)).toThrow('invalid weekly M1 output')
  })
})
