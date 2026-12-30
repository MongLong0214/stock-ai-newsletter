/** Historical fit rehearsal only. No candidate plan, prospective fit, power test, registration or serving. */
import { createInnerOofSplit, distinctOriginDates, isTrainRowAvailable, sortStudyRows, studyWalkForwardSchedule } from '@/lib/tli/eval/walk-forward'
import { CONFIRMATORY_FEATURE_NAMES } from '@/lib/tli/features/build-confirmatory-features'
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
    'zero finite observed values', 'availability_row_identity_mismatch', 'invalid M1 training dataset',
    'availability_origin_schedule_mismatch', 'lbfgs failed to converge', 'OOF', 'estimator fit failed', 'ConvergenceWarning', 'Failed to download',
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

/** Check each real, time-purged inner training matrix. Neither y nor a validation value selects a date. */
export function weeklyTrainingSupport({ study, schedule }: Pick<ScientificReplay, 'study' | 'schedule'>) {
  const rows = joinScientificM1Rows(study).filter(r => !r.abstain)
  const split = studyWalkForwardSchedule(schedule.map(o => o.originDate))
  const origins = new Map(schedule.map(o => [o.originDate, o]))
  const blocked: { date: string; validation: string; slots: string[] }[] = []
  let firstSupported: string | null = null
  for (const origin of schedule.slice(split.initialTrainOriginCount)) {
    const train = rows.filter(r => r.baseDate < origin.originDate && isTrainRowAvailable(r, origin)
      && origins.get(r.baseDate)?.decisions.findLast(d =>
        Date.parse(d.evaluatedAt) <= Date.parse(origin.forecastCutoff))?.eligible)
    const dates = distinctOriginDates(train)
    const { folds } = createInnerOofSplit(dates)
    let problem = false
    for (const fold of folds) {
      const validation = origins.get(fold.validationOrigin)!
      const inside = train.filter(r => fold.trainOrigins.includes(r.baseDate) && isTrainRowAvailable(r, validation))
      const slots = CONFIRMATORY_FEATURE_NAMES.filter((_, j) =>
        !inside.some(r => !r.missingFlags[j] && Number.isFinite(r.features[j])))
      if (!slots.length) continue
      if (firstSupported) throw new Error('weekly M1 feature support lost after initial training')
      blocked.push({ date: origin.originDate, validation: validation.originDate, slots })
      problem = true
      break
    }
    if (!problem) firstSupported ??= origin.originDate
  }
  return { blocked, firstSupported }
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
  const support = weeklyTrainingSupport({ study, schedule })
  if (!support.firstSupported) throw new Error('weekly M1 has no trainable test origins')
  const errors: number[] = []
  const references = benchmark.folds.slice(support.blocked.length)
  const folds = tests.slice(support.blocked.length).map(({ originDate: date, forecastCutoff }, i) => {
    const reference = references[i]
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
  const paired = references.reduce((n, r) => n + r.rows, 0)
  if (errors.length !== paired || (!support.blocked.length && paired !== benchmark.paired.rows)) throw new Error('weekly M1 coverage mismatch')
  return {
    purpose: 'training-rehearsal-only' as const, folds, pairs: errors.length,
    warmup: support.blocked.length, brier: avg(errors),
    phaseBrier: references.reduce((s, r) => s + r.brier.phase * r.rows, 0) / paired,
    improvedWeeks: folds.filter(f => f.brier < f.phaseBrier).length,
  }
}

export type WeeklyRehearsal = ReturnType<typeof rehearseWeeklyM1>
