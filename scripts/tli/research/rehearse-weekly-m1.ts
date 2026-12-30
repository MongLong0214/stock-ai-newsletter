/** Historical fit rehearsal only. No candidate plan, prospective fit, power test, registration or serving. */
import { createInnerOofSplit, distinctOriginDates, isTrainRowAvailable, sortStudyRows, studyWalkForwardSchedule } from '@/lib/tli/eval/walk-forward'
import { toBrierError } from '@/lib/tli/eval/metrics'
import { predictM1Probability, type M1FeatureRow } from '@/lib/tli/model/m1'
import { avg } from '@/lib/tli/normalize'
import { buildTrainingDataset, joinScientificM1Rows } from '@/scripts/tli/learn/offline-eval-scientific-m1'
import { defaultScientificM1Trainer, ScientificM1TrainingError, trainScientificM1Fit } from '@/scripts/tli/learn/scientific-m1-fit'
import type { ScientificReplay } from '@/scripts/tli/learn/load-scientific-study'
import type { PrecisionPanel, replayInterestPrecision } from './evaluate-interest-precision'

/** Keep raw trainer stderr, potentially including input values, out of Actions. */
export function weeklyFailure(error: unknown) {
  if (!(error instanceof ScientificM1TrainingError)) {
    return error instanceof Error ? error.message.slice(0, 350) : 'unexpected response'
  }
  const fit = /^(rehearsal-\d{4}-\d{2}-\d{2}|outer-\d+|prospective)(?:$|:)/.exec(error.detail)?.[1]
  const category = [
    'runtime contract violation', 'both outcome classes', 'nonfinite', 'Platt calibration',
    'OOF', 'estimator fit failed', 'ConvergenceWarning', 'Failed to download',
    'Failed to fetch', 'Failed to install', 'scientific training failed',
  ].find(reason => error.detail.includes(reason))
  return [error.code, fit, category].filter(Boolean).join(' ')
}

type Checkpoint = ReturnType<typeof replayInterestPrecision>
type Fit = (input: Omit<Parameters<typeof trainScientificM1Fit>[0], 'trainer'>) => (values: M1FeatureRow) => number | null

const fitTrainingOnly: Fit = input => {
  console.info('주간 M1 학습', input.trainedAt, input.trainingOrigins.length + '주', input.dataset.rows.length + '건')
  const { artifact } = trainScientificM1Fit({ ...input, trainer: defaultScientificM1Trainer })
  return features => predictM1Probability(artifact, features)
}

export function rehearseWeeklyM1(
  { study, schedule }: ScientificReplay, panel: PrecisionPanel, benchmark: Checkpoint,
  workDir: string, fit: Fit = fitTrainingOnly,
) {
  const all = sortStudyRows(joinScientificM1Rows(study).filter(r => !r.abstain))
  const rows = new Map(panel.samples.map(s => [s.baseDate + '|' + s.themeId, s]))
  if (rows.size !== panel.samples.length || rows.size !== all.length
    || new Set(all.map(r => r.baseDate + '|' + r.themeId)).size !== all.length
    || all.some(r => {
      const s = rows.get(r.baseDate + '|' + r.themeId)
      return !s || s.label !== r.y || s.futureDates.join() !== r.futureDates.join()
        || Date.parse(s.availableAt) !== Math.max(Date.parse(r.labelFinalizedAt), Date.parse(r.labelSourceRunCompletedAt))
    })) throw new Error('weekly M1 paired row mismatch')

  const calendar = studyWalkForwardSchedule(schedule.map(o => o.originDate))
  const tests = schedule.slice(calendar.initialTrainOriginCount)
  if (!tests.length || tests.length !== benchmark.folds.length || calendar.kind !== benchmark.schedule) {
    throw new Error('weekly M1 rehearsal schedule mismatch')
  }
  const errors: number[] = []
  const folds = tests.map(({ originDate: date, forecastCutoff }, i) => {
    const reference = benchmark.folds[i]
    const cutoff = Date.parse(forecastCutoff)
    const allowed = new Set(schedule.filter(o => o.originDate < date &&
      o.decisions.findLast(d => Date.parse(d.evaluatedAt) <= cutoff)?.eligible).map(o => o.originDate))
    const train = all.filter(r => allowed.has(r.baseDate) && isTrainRowAvailable(r, { originDate: date, forecastCutoff }))
    const trainDates = distinctOriginDates(train)
    const test = all.filter(r => r.baseDate === date)
    if (reference.date !== date || reference.trainRows !== train.length || reference.trainOrigins !== trainDates.length
      || !test.length || test.length !== reference.testRows || test.filter(r => r.y).length !== reference.positives) {
      throw new Error('weekly M1 comparison mismatch at ' + date)
    }
    // The trainer never receives a test row or the future schedule.
    const predict = fit({
      fitId: 'rehearsal-' + date, dataset: buildTrainingDataset(train), joinedRows: train,
      studyOrigins: study.origins.filter(o => trainDates.includes(o.originDate)),
      trainingOrigins: trainDates, innerOof: createInnerOofSplit(trainDates),
      workDir, trainedAt: date,
    })
    const loss = test.map(row => {
      const p = predict({ values: row.features, missingFlags: row.missingFlags, abstain: row.abstain })
      if (p === null || !Number.isFinite(p) || p < 0 || p > 1) throw new Error('invalid weekly M1 output at ' + date)
      return toBrierError(p, row.y)
    })
    errors.push(...loss)
    return { date, pairs: loss.length, brier: avg(loss), phaseBrier: reference.brier.phase }
  })
  if (errors.length !== benchmark.paired.rows) throw new Error('weekly M1 coverage mismatch')
  return {
    purpose: 'training-rehearsal-only' as const, folds, pairs: errors.length,
    brier: avg(errors), phaseBrier: benchmark.paired.brier.phase,
    improvedWeeks: folds.filter(f => f.brier < f.phaseBrier).length,
  }
}

export type WeeklyRehearsal = ReturnType<typeof rehearseWeeklyM1>
