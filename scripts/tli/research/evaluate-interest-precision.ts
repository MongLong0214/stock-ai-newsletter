/** Paired, retrospective input diagnostic. Never produces model artifacts or public forecasts. */
import { formatKSTDateFromTimestamp, isCalendarDay } from '@/lib/tli/date-utils'
import { toBrierError } from '@/lib/tli/eval/metrics'
import type { StudyOrigin } from '@/lib/tli/eval/types'
import { INITIAL_TRAIN_ORIGIN_COUNT, isTrainRowAvailable, studyWalkForwardSchedule } from '@/lib/tli/eval/walk-forward'
import { calculateInterestSlots, CONFIRMATORY_FEATURE_NAMES } from '@/lib/tli/features/build-confirmatory-features'
import {
  fitPersistenceBaseline, fitScientificBaselines, predictBAblStrataBaseline, predictClimatologyBaseline,
  predictPersistenceBaseline, toPersistenceStratum,
} from '@/lib/tli/model/baselines'
import { avg } from '@/lib/tli/normalize'
import { getKoreanTradingDateWindow, isKoreanTradingDate } from '@/lib/tli/trading-calendar'

interface AuditOrigin extends StudyOrigin {
  /** Revisions in ledger (evaluated_at, id) order. Eligible means mature AND eligible. */
  readonly decisions: readonly { evaluatedAt: string; eligible: boolean }[]
}

interface Sample {
  readonly themeId: string
  readonly baseDate: string
  readonly cutoffAt: string
  readonly collectedAt: string
  readonly dates: readonly string[]
  /** Both arrays must come from the identical manifest-bound DataLab response. */
  readonly rounded: readonly number[]
  readonly normalized: readonly number[]
  readonly phase: string | null
  readonly pastDates: readonly string[]
  readonly futureDates: readonly string[]
  /** Later of the final label timestamp and its source run completion. */
  readonly availableAt: string
  readonly label: boolean
}

export interface PrecisionPanel {
  readonly studyContractId: string
  readonly studyContractSha256: string
  readonly origins: readonly AuditOrigin[]
  readonly samples: readonly Sample[]
}

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error('precision-replay: ' + reason)
}

const returnIndex = CONFIRMATORY_FEATURE_NAMES.indexOf('interest_return_10d')
function interestReturn(values: readonly number[]) {
  const slot = calculateInterestSlots(values)[returnIndex]
  return slot.missing ? null : slot.value
}

export function validatePrecisionPanel({ origins, samples, studyContractId, studyContractSha256 }: PrecisionPanel) {
  check(studyContractId && /^[a-f0-9]{64}$/.test(studyContractSha256), 'missing study contract')
  const byDate = new Map(origins.map(o => [o.originDate, o]))
  check(byDate.size === origins.length && origins.length > INITIAL_TRAIN_ORIGIN_COUNT, 'invalid origins')
  const keys = new Set<string>()
  const calendar = new Map<string, string[]>()
  for (const origin of origins) {
    const { originDate, forecastCutoff, decisions } = origin
    check(isCalendarDay(originDate) && isKoreanTradingDate(originDate)
      && formatKSTDateFromTimestamp(forecastCutoff) === originDate, 'invalid origin')
    check(decisions.at(-1)?.eligible && decisions.every((d, i) =>
      Date.parse(d.evaluatedAt) >= Date.parse(i ? decisions[i - 1].evaluatedAt : forecastCutoff)
      && typeof d.eligible === 'boolean'), 'incomplete decision history')
    calendar.set(originDate, getKoreanTradingDateWindow({ baseDate: originDate, startOffset: -20, endOffset: 5 }))
  }
  const seen = new Set<string>()
  for (const s of samples) {
    const id = s.themeId + '|' + s.baseDate
    const days = calendar.get(s.baseDate)
    check(days && s.themeId && !keys.has(id), 'unknown or duplicate row')
    keys.add(id)
    seen.add(s.baseDate)
    check(byDate.get(s.baseDate)?.forecastCutoff === s.cutoffAt
      && Date.parse(s.collectedAt) <= Date.parse(s.cutoffAt)
      && (formatKSTDateFromTimestamp(s.collectedAt) ?? '') >= days[19], 'invalid collection cutoff')
    check(s.dates.join() === days.slice(0, 20).join() && s.pastDates.join() === days.slice(16, 21).join()
      && s.futureDates.join() === days.slice(21).join(), 'unexpected date window')
    check(s.rounded.length === 20 && s.rounded.every(x => Number.isInteger(x) && x >= 0 && x <= 100)
      && s.normalized.length === 20 && s.normalized.every(x => Number.isFinite(x) && x >= 0 && x <= 100),
    'invalid observations')
    check(typeof s.label === 'boolean' && (formatKSTDateFromTimestamp(s.availableAt) ?? '') >= days[25], 'invalid outcome')
  }
  check(seen.size === byDate.size, 'empty origin')
  return byDate
}

interface Scores {
  y: boolean
  rounded: number
  normalized: number
  phase: number
  climate: number
}

function summarize(scores: Scores[]) {
  const mean = (k: keyof Omit<Scores, 'y'>) => avg(scores.map(s => s[k]))
  const brier = (k: keyof Omit<Scores, 'y'>) => avg(scores.map(s => toBrierError(s[k], s.y)))
  return {
    rows: scores.length,
    positives: scores.filter(s => s.y).length,
    meanPredicted: { rounded: mean('rounded'), normalized: mean('normalized'), phase: mean('phase'), climate: mean('climate') },
    brier: { rounded: brier('rounded'), normalized: brier('normalized'), phase: brier('phase'), climate: brier('climate') },
  }
}

export function replayInterestPrecision(panel: PrecisionPanel) {
  const byDate = validatePrecisionPanel(panel)
  const dates = [...byDate.keys()].sort()
  const schedule = studyWalkForwardSchedule(dates)
  check(schedule.initialTrainOriginCount < dates.length, 'no holdout')
  const rows = panel.samples.map(s => ({
    id: s.themeId + '|' + s.baseDate,
    themeId: s.themeId,
    baseDate: s.baseDate,
    futureDates: s.futureDates,
    labelFinalizedAt: s.availableAt,
    labelSourceRunCompletedAt: s.availableAt,
    bablPhase: s.phase,
    rounded: interestReturn(s.rounded),
    normalized: interestReturn(s.normalized),
    y: s.label,
  })).sort((a, b) => a.id.localeCompare(b.id))

  const paired: Scores[] = []
  const folds = dates.slice(schedule.initialTrainOriginCount).map(date => {
    const origin = byDate.get(date)!
    const cutoff = Date.parse(origin.forecastCutoff)
    const allowed = new Set(panel.origins.filter(o => o.originDate < date &&
      o.decisions.findLast(d => Date.parse(d.evaluatedAt) <= cutoff)?.eligible).map(o => o.originDate))
    const train = rows.filter(r => allowed.has(r.baseDate) && isTrainRowAvailable(r, origin))
    const trainOrigins = new Set(train.map(r => r.baseDate)).size
    check(trainOrigins >= INITIAL_TRAIN_ORIGIN_COUNT, 'insufficient training at ' + date)
    const training = (source: 'rounded' | 'normalized') => train.map(r => ({
      studyContractId: panel.studyContractId, studyContractSha256: panel.studyContractSha256,
      originDate: r.baseDate, themeId: r.themeId, bablPhase: r.bablPhase, y: r.y, interestReturn10d: r[source],
    }))
    const { primary, secondary } = fitScientificBaselines({ rows: training('rounded') })
    const precise = fitPersistenceBaseline({ rows: training('normalized') })
    check(secondary.climatology, 'no climatology')
    const climate = predictClimatologyBaseline(secondary.climatology)
    const scores = rows.filter(r => r.baseDate === date).map(r => {
      const features = { id: r.id, originDate: date, themeId: r.themeId, bablPhase: r.bablPhase, interestReturn10d: r.rounded }
      return {
        phase: predictBAblStrataBaseline(primary, features),
        climate,
        rounded: predictPersistenceBaseline(secondary.persistence, features),
        normalized: predictPersistenceBaseline(precise, { ...features, interestReturn10d: r.normalized }),
        y: r.y,
      }
    })
    paired.push(...scores)
    return { date, trainRows: train.length, trainOrigins, testRows: scores.length, ...summarize(scores) }
  })
  return {
    purpose: 'research-only' as const,
    schedule: schedule.kind,
    input: {
      rows: rows.length,
      origins: dates.length,
      roundedAllZero: panel.samples.filter(s => s.rounded.every(v => v === 0)).length,
      roundedFlatButMoving: panel.samples.filter(s => new Set(s.rounded).size === 1 && new Set(s.normalized).size > 1).length,
      changedStratum: rows.filter(r => toPersistenceStratum(r.rounded) !== toPersistenceStratum(r.normalized)).length,
    },
    folds,
    paired: summarize(paired),
  }
}
