import { describe, expect, it } from 'vitest'
import { createInnerOofSplit, createStudyWalkForwardFolds } from '../../../../lib/tli/eval/walk-forward'
import { buildScientificBaselineEvaluation } from '../offline-eval-baselines'
import { buildScientificBaselineGateInput, createScientificBaselineGateInputSchema } from '../offline-eval-baseline-gate'
import { computeStudyOriginScheduleSha256 } from '../offline-eval-study-lock'
import { buildScientificM1EvaluationPlan } from '../offline-eval-scientific-m1'
import { parseScientificM1StudyInput } from '../scientific-m1-input'
import { buildScientificM1Fixture } from './offline-eval-scientific-m1-fixture'

// Actual eligible Mondays through 2026-12-28, then illustrative dates only. All labels are synthetic.
const dates = [
  '2026-07-27', '2026-08-03', '2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21',
  '2026-09-28', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16',
  '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04',
  '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-15', '2027-02-22', '2027-03-08',
]
const origins = dates.map(originDate => ({ originDate, forecastCutoff: originDate + 'T09:00:00.000Z' }))
const study = (count: number) => parseScientificM1StudyInput(
  buildScientificM1Fixture('known_signal', origins.slice(0, count), '2027-03-31T09:00:00.000Z'),
)

describe('Monday schedule with a T+5 target', () => {
  it('needs one more independent test week when the 14th overlaps the 13th horizon', () => {
    expect(() => buildScientificM1EvaluationPlan(study(26))).toThrow(/12 OOS test origins < 13/)
  })

  it('keeps the embargoed origin, purges overlapping rows and evaluates every later Monday', () => {
    const plan = buildScientificM1EvaluationPlan(study(27))
    expect(plan.testOriginCount).toBe(13)
    expect(plan.outerFolds.map(fold => fold.testOrigin.originDate)).toEqual(dates.slice(14, 27))
    const first = plan.outerFolds[0]
    expect(first.candidateTrainOrigins).toEqual(dates.slice(0, 14))
    expect(first.trainingOrigins).toEqual(dates.slice(0, 13))
    expect(first.innerOof.foldCount).toBe(5)
    expect(first.purgedRowIds.filter(id => id.startsWith('label-13-'))).toHaveLength(12)
    expect(plan.outerFolds[1].trainingOrigins).toContain('2026-11-16')
    expect(plan.prospective.trainingOrigins).toEqual(dates.slice(0, 27))
  })

  it('rebuilds the same split independently for the comparator and rejects skipped tests', () => {
    const input = study(27)
    const plan = buildScientificM1EvaluationPlan(input)
    const studyId = { studyContractId: plan.studyContractId, studyContractSha256: plan.studyContractSha256 }
    const lock = {
      ...studyId,
      studyOriginScheduleSha256: computeStudyOriginScheduleSha256({ ...studyId, studyOriginSchedule: input.origins }),
    }
    const comparator = buildScientificBaselineEvaluation({
      datasetManifest: input.dataset.manifest,
      origins: input.origins,
      rows: plan.rows.map(row => ({
        ...studyId, ...row, bablPhase: null, interestReturn10d: null, interestSlope7d: null, newsMomentum: null,
        y: row.y,
      })),
    }, lock)
    const gate = buildScientificBaselineGateInput(comparator, lock)
    expect(gate.walkForwardSplitSha256).toBe(plan.walkForwardSplitSha256)
    expect(gate.primaryArtifacts[0].testOrigin).toBe('2026-11-23')
    const schema = createScientificBaselineGateInputSchema(lock)
    expect(schema.safeParse({ ...gate, primaryArtifacts: gate.primaryArtifacts.slice(1) }).success).toBe(false)
    expect(schema.safeParse({ ...gate, walkForwardSplitSha256: 'f'.repeat(64) }).success).toBe(false)
  })

  it('never shifts evaluation according to the availability or labels of a later week', () => {
    const split = createStudyWalkForwardFolds({ origins, rows: [] })
    expect(split.folds[0].testOrigin.originDate).toBe('2026-11-23')
    expect(split.testOriginCount).toBe(14)
    expect(() => createInnerOofSplit(dates.slice(0, 12))).toThrow(/K=4 < 5 for N=12/)
  })

  it('rejects impossible calendar dates before deriving a schedule', () => {
    const invalid = origins.map((origin, i) => i === 12 ? { ...origin, originDate: '2026-10-32' } : origin)
    expect(() => createStudyWalkForwardFolds({ origins: invalid, rows: [] })).toThrow(/ISO date/)
  })
})
