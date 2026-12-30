/** Three-way retrospective diagnostic. It never replaces the registered binary endpoint. */
import { INITIAL_TRAIN_ORIGIN_COUNT, isTrainRowAvailable, studyWalkForwardSchedule } from '@/lib/tli/eval/walk-forward'
import { labelGtAV2 } from '@/lib/tli/labels/gt-a-v2'
import { validatePrecisionPanel } from './evaluate-interest-precision'
import type { PathPanel } from './evaluate-weekly-paths'

const directions = ['up', 'level', 'down'] as const
type Direction = typeof directions[number]
type State = Direction | 'unknown'
type Counts = Record<Direction, number>

export function outcomeDirection(up: boolean, g: number): Direction {
  if (!Number.isFinite(g) || Math.abs(g) > 1.5 ||
    (up ? g < Math.log(1.1) - 1e-12 : g > Math.log(1.1) + 1e-12)) {
    throw new Error('weekly direction: invalid final label')
  }
  // Up is the exact rational GTA label. The additional lower cut is exploratory on the stored log scale.
  return up ? 'up' : g <= Math.log(0.9) ? 'down' : 'level'
}

const empty = (): Counts => ({ up: 0, level: 0, down: 0 })
const matrix = (): Record<State, Counts> => ({ up: empty(), level: empty(), down: empty(), unknown: empty() })
const total = (c: Counts) => c.up + c.level + c.down

/** Prior five versus recent five from T-10..T-1, both inside the SAME pre-cutoff response. */
function state(values: readonly number[]): State {
  const result = labelGtAV2({ pastValues: values.slice(-10, -5), futureValues: values.slice(-5) })
  return result.kind === 'eligible' ? outcomeDirection(result.yBinary, result.gLogRatio) : 'unknown'
}

// Proper multiclass Brier score (sum of three squared errors). Unknown history falls back to climate.
function loss(y: Direction, climate: Counts, group?: Counts) {
  const n = total(climate)
  return directions.reduce((sum, d) => {
    const prior = climate[d] / n
    const p = group ? (group[d] + 20 * prior) / (total(group) + 20) : prior
    return sum + (p - Number(d === y)) ** 2
  }, 0)
}

export function replayWeeklyDirection(panel: PathPanel) {
  const byDate = validatePrecisionPanel(panel)
  const dates = [...byDate.keys()].sort()
  const first = studyWalkForwardSchedule(dates).initialTrainOriginCount
  if (first >= dates.length) throw new Error('weekly direction: no holdout')
  const rows = panel.samples.map(s => ({
    id: s.themeId + '|' + s.baseDate, themeId: s.themeId, baseDate: s.baseDate,
    futureDates: s.futureDates, labelFinalizedAt: s.availableAt, labelSourceRunCompletedAt: s.availableAt,
    input: state(s.normalized), y: outcomeDirection(s.label, s.gLogRatio),
  })).sort((a, b) => a.id.localeCompare(b.id))
  const counts = empty()
  const transitions = matrix()
  let conditional = 0
  let baseline = 0
  const folds = dates.slice(first).map(date => {
    const origin = byDate.get(date)!
    const cutoff = Date.parse(origin.forecastCutoff)
    const allowed = new Set(panel.origins.filter(o => o.originDate < date &&
      o.decisions.findLast(d => Date.parse(d.evaluatedAt) <= cutoff)?.eligible).map(o => o.originDate))
    const train = rows.filter(r => allowed.has(r.baseDate) && isTrainRowAvailable(r, origin))
    if (new Set(train.map(r => r.baseDate)).size < INITIAL_TRAIN_ORIGIN_COUNT) {
      throw new Error('weekly direction: insufficient mature training origins')
    }
    const climate = empty()
    const groups = matrix()
    for (const r of train) {
      climate[r.y]++
      groups[r.input][r.y]++
    }
    const test = rows.filter(r => r.baseDate === date)
    let signalLoss = 0
    let priorLoss = 0
    for (const r of test) {
      counts[r.y]++
      transitions[r.input][r.y]++
      signalLoss += loss(r.y, climate, r.input === 'unknown' ? undefined : groups[r.input])
      priorLoss += loss(r.y, climate)
    }
    conditional += signalLoss
    baseline += priorLoss
    return { date, train: train.length, n: test.length, conditional: signalLoss / test.length, prior: priorLoss / test.length }
  })
  return {
    counts, transitions, folds, improvedWeeks: folds.filter(f => f.conditional < f.prior).length,
    conditional: conditional / total(counts), prior: baseline / total(counts),
  }
}
