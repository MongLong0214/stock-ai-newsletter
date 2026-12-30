import { canonicalJsonV1Sha256, type CanonicalJsonValue } from '@/lib/tli/canonical-json-v1'
import { isCalendarDay } from '@/lib/tli/date-utils'
import { addKoreanTradingDays } from '@/lib/tli/trading-calendar'
import type {
  DateRange,
  EvalObservation,
  InnerOofFold,
  InnerOofSplit,
  StudyEvalRow,
  StudyOrigin,
  StudyWalkForwardFold,
  StudyWalkForwardSplit,
  WalkForwardFold,
} from './types'

/** Minimum distinct training origins required by the inner split. */
export const INITIAL_TRAIN_ORIGIN_COUNT = 13
/** A candidate may not start below this many clean origins for one study contract. */
export const MIN_CLEAN_ORIGIN_COUNT = 26
export const MIN_OOS_TEST_ORIGIN_COUNT = 13
/** Inner/OOF split: `K = min(8, N - 8)`, invalid below 5. */
export const MAX_INNER_FOLD_COUNT = 8
export const INNER_TRAIN_ORIGIN_RESERVE = 8
export const MIN_INNER_FOLD_COUNT = 5

const dateRange = <T extends EvalObservation>(rows: readonly T[]): DateRange | null => {
  if (rows.length === 0) return null
  const dates = rows.map((row) => row.baseDate).sort()
  return { start: dates[0], end: dates[dates.length - 1] }
}

const clusterCount = <T extends EvalObservation>(rows: readonly T[]): number => (
  new Set(rows.map((row) => row.themeId)).size
)

const rowsForDates = <T extends EvalObservation>(rows: readonly T[], dates: ReadonlySet<string>): T[] => (
  rows.filter((row) => dates.has(row.baseDate))
)

/**
 * @deprecated Retired by the TLI v3 scientific rebuild: the integer `-5` trading-day purge
 * heuristic cannot prove label/source availability at the test forecast cutoff. Use
 * {@link createStudyWalkForwardFolds} with {@link isTrainRowAvailable}. Kept only so that the
 * existing `scripts/tli/learn/*` offline-eval callers keep compiling.
 */
export function createWalkForwardFolds<T extends EvalObservation>(
  rows: readonly T[],
  options: {
    readonly foldCount?: number
    readonly purgeGapTradingDays?: number
    readonly testWindowDateCount?: number
  } = {},
): WalkForwardFold<T>[] {
  const sortedRows = [...rows].sort((left, right) => (
    left.baseDate === right.baseDate ? left.id.localeCompare(right.id) : left.baseDate.localeCompare(right.baseDate)
  ))
  const dates = [...new Set(sortedRows.map((row) => row.baseDate))]
  const foldCount = options.foldCount ?? 3
  const testWindowDateCount = options.testWindowDateCount ?? Math.max(1, Math.floor(dates.length / (foldCount + 2)))
  const purgeGapTradingDays = options.purgeGapTradingDays ?? 5
  const folds: WalkForwardFold<T>[] = []

  for (let index = 0; index < foldCount; index++) {
    const testStartIndex = dates.length - testWindowDateCount * (foldCount - index)
    if (testStartIndex <= 0) continue
    const testDates = dates.slice(testStartIndex, testStartIndex + testWindowDateCount)
    const testStart = testDates[0]
    if (!testStart) continue
    const purgeCutoff = addKoreanTradingDays(testStart, -purgeGapTradingDays)
    const trainDateSet = new Set(dates.filter((date) => date <= purgeCutoff))
    const purgeDateSet = new Set(dates.filter((date) => date > purgeCutoff && date < testStart))
    const testDateSet = new Set(testDates)
    const train = rowsForDates(sortedRows, trainDateSet)
    const test = rowsForDates(sortedRows, testDateSet)
    const testRange = dateRange(test)
    if (train.length === 0 || testRange === null) continue
    folds.push({
      foldId: `wf-${folds.length + 1}`,
      train,
      purge: rowsForDates(sortedRows, purgeDateSet),
      test,
      trainDateRange: dateRange(train),
      testDateRange: testRange,
      trainClusterCount: clusterCount(train),
      testClusterCount: clusterCount(test),
    })
  }

  return folds
}

/**
 * Purge/availability predicate. A train row is usable for a test origin only when all three hold:
 * `max(future_dates) < test origin date`, `label.finalized_at <= test forecast cutoff`, and
 * `label_source_run.completed_at <= test forecast cutoff`.
 *
 * Fail-closed: a row with no future dates, a malformed date, or an unparseable timestamp is purged
 * rather than trusted, because an unverifiable row cannot be proven leak-free.
 */
export function isTrainRowAvailable(row: StudyEvalRow, testOrigin: StudyOrigin): boolean {
  if (!isCalendarDay(testOrigin.originDate)) return false
  if (row.futureDates.length === 0) return false
  if (!row.futureDates.every(isCalendarDay)) return false

  const maxFutureDate = row.futureDates.reduce((max, date) => (date > max ? date : max), row.futureDates[0])
  if (maxFutureDate >= testOrigin.originDate) return false

  const forecastCutoff = Date.parse(testOrigin.forecastCutoff)
  const finalizedAt = Date.parse(row.labelFinalizedAt)
  const sourceCompletedAt = Date.parse(row.labelSourceRunCompletedAt)
  if (!Number.isFinite(forecastCutoff) || !Number.isFinite(finalizedAt) || !Number.isFinite(sourceCompletedAt)) return false

  return finalizedAt <= forecastCutoff && sourceCompletedAt <= forecastCutoff
}

export function distinctOriginDates<T extends EvalObservation>(rows: readonly T[]): string[] {
  return [...new Set(rows.map((row) => row.baseDate))].sort()
}

/** SHA-256 of the `canonical-json-v1` bytes of a split's origin lists, for the fold/model manifest. */
export function computeSplitOriginsSha256(split: CanonicalJsonValue): string {
  return canonicalJsonV1Sha256(split)
}

const sortedUniqueOrigins = (origins: readonly string[], context: string): string[] => {
  for (const origin of origins) {
    if (!isCalendarDay(origin)) throw new Error(`${context}: origin "${origin}" is not an ISO date`)
  }
  const sorted = [...origins].sort()
  for (let index = 1; index < sorted.length; index++) {
    if (sorted[index] === sorted[index - 1]) throw new Error(`${context}: duplicate origin "${sorted[index]}"`)
  }
  return sorted
}

/**
 * Inner/OOF split of one outer train block (or the prospective full train block): the last
 * `K = min(8, N - 8)` origins each become a one-origin validation fold trained only on strictly
 * earlier origins. `K < 5` is an invalid fold and hard-fails instead of silently shrinking.
 */
export function createInnerOofSplit(origins: readonly string[]): InnerOofSplit {
  const sorted = sortedUniqueOrigins(origins, 'inner-oof-split')
  const originCount = sorted.length
  const foldCount = Math.min(MAX_INNER_FOLD_COUNT, originCount - INNER_TRAIN_ORIGIN_RESERVE)
  if (foldCount < MIN_INNER_FOLD_COUNT) {
    throw new Error(
      `inner-oof-split: K=${foldCount} < ${MIN_INNER_FOLD_COUNT} for N=${originCount} distinct origins`,
    )
  }

  const folds: InnerOofFold[] = []
  for (let index = 0; index < foldCount; index++) {
    const validationIndex = originCount - foldCount + index
    folds.push({
      foldId: `inner-${(index + 1).toString().padStart(2, '0')}`,
      validationOrigin: sorted[validationIndex],
      trainOrigins: sorted.slice(0, validationIndex),
    })
  }

  return {
    originCount,
    foldCount,
    folds,
    splitOriginsSha256: computeSplitOriginsSha256({
      kind: 'inner-oof-split-v1',
      originCount,
      foldCount,
      folds: folds.map((fold) => ({
        validationOrigin: fold.validationOrigin,
        trainOrigins: fold.trainOrigins,
      })),
    }),
  }
}

/**
 * Calendar amendment for the retrospective T+5 study. Determine the prefix before
 * looking at any rows. A test on the 13th origin's T+5 would always leave N<=12
 * after strict purging (K<=4). Keep intervening origins in the training pool.
 * Never replace a later failed fold or skip a test because of labels/coverage.
 * Schedules without overlap retain their original v1 split digest.
 */
export function studyWalkForwardSchedule(sortedDates: readonly string[]) {
  const anchor = sortedDates[INITIAL_TRAIN_ORIGIN_COUNT - 1]
  if (!anchor || !isCalendarDay(anchor)) throw new Error('study-walk-forward: invalid initial train block')
  const lastTargetDate = addKoreanTradingDays(anchor, 5)
  let initialTrainOriginCount = INITIAL_TRAIN_ORIGIN_COUNT
  while (initialTrainOriginCount < sortedDates.length && sortedDates[initialTrainOriginCount] <= lastTargetDate) {
    initialTrainOriginCount++
  }
  return {
    initialTrainOriginCount,
    kind: initialTrainOriginCount === INITIAL_TRAIN_ORIGIN_COUNT
      ? 'study-walk-forward-split-v1' as const
      : 'study-walk-forward-split-v2-calendar-t5' as const,
  }
}

/** The same deterministic order is used in training and in byte-for-byte rehearsal checks. */
export function sortStudyRows<T extends StudyEvalRow>(rows: readonly T[]): T[] {
  return [...rows].sort((left, right) => (
    left.baseDate === right.baseDate ? left.id.localeCompare(right.id) : left.baseDate.localeCompare(right.baseDate)
  ))
}

/** One test origin at a time. All theme rows for an origin stay on the same side. */
export function createStudyWalkForwardFolds<T extends StudyEvalRow>(input: {
  readonly origins: readonly StudyOrigin[]
  readonly rows: readonly T[]
}): StudyWalkForwardSplit<T> {
  const originDates = sortedUniqueOrigins(input.origins.map((origin) => origin.originDate), 'study-walk-forward')
  if (originDates.length < MIN_CLEAN_ORIGIN_COUNT) {
    throw new Error(
      `study-walk-forward: ${originDates.length} clean origins < ${MIN_CLEAN_ORIGIN_COUNT} required to start a candidate`,
    )
  }

  const originByDate = new Map(input.origins.map((origin) => [origin.originDate, origin]))
  for (const origin of input.origins) {
    if (!Number.isFinite(Date.parse(origin.forecastCutoff))) {
      throw new Error(`study-walk-forward: origin "${origin.originDate}" has an unparseable forecast cutoff`)
    }
  }
  for (const row of input.rows) {
    if (!originByDate.has(row.baseDate)) {
      throw new Error(`study-walk-forward: row "${row.id}" has base date "${row.baseDate}" outside the study origins`)
    }
  }

  const sortedRows = sortStudyRows(input.rows)

  const { initialTrainOriginCount, kind } = studyWalkForwardSchedule(originDates)
  const folds: StudyWalkForwardFold<T>[] = []
  for (let index = initialTrainOriginCount; index < originDates.length; index++) {
    const testOriginDate = originDates[index]
    const testOrigin = originByDate.get(testOriginDate)
    if (!testOrigin) throw new Error(`study-walk-forward: missing origin "${testOriginDate}"`)

    const candidateTrainOrigins = originDates.slice(0, index)
    const candidateTrainOriginSet = new Set(candidateTrainOrigins)
    const candidateTrainRows = sortedRows.filter((row) => candidateTrainOriginSet.has(row.baseDate))
    const train = candidateTrainRows.filter((row) => isTrainRowAvailable(row, testOrigin))
    const purged = candidateTrainRows.filter((row) => !isTrainRowAvailable(row, testOrigin))
    const test = sortedRows.filter((row) => row.baseDate === testOriginDate)
    const trainOrigins = distinctOriginDates(train)
    const sequence = folds.length + 1

    folds.push({
      foldId: `outer-${sequence.toString().padStart(2, '0')}`,
      sequence,
      testOrigin,
      candidateTrainOrigins,
      trainOrigins,
      train,
      purged,
      test,
      splitOriginsSha256: computeSplitOriginsSha256({
        kind: 'outer-fold-split-v1',
        sequence,
        testOrigin: testOriginDate,
        trainOrigins,
      }),
    })
  }

  if (folds.length < MIN_OOS_TEST_ORIGIN_COUNT) {
    throw new Error(`study-walk-forward: ${folds.length} OOS test origins < ${MIN_OOS_TEST_ORIGIN_COUNT} required`)
  }

  return {
    originCount: originDates.length,
    initialTrainOriginCount,
    testOriginCount: folds.length,
    folds,
    splitOriginsSha256: computeSplitOriginsSha256({
      kind,
      originCount: originDates.length,
      initialTrainOriginCount,
      folds: folds.map((fold) => ({
        sequence: fold.sequence,
        testOrigin: fold.testOrigin.originDate,
        trainOrigins: fold.trainOrigins,
      })),
    }),
  }
}
