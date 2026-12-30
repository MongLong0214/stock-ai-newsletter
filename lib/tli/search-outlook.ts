/**
 * Exploratory search estimate. This is fitted to observed search levels only.
 * It has no access to the registered prediction or release pipeline.
 */
export const searchDirections = ['up', 'level', 'down'] as const
export type SearchDirection = typeof searchDirections[number]
export type Triple = [number, number, number]
export type SearchOutlook = {
  method: 'search-trend-v1'
  baseDate: string
  observedThrough: string
  startDate: string
  endDate: string
  percentages: Record<SearchDirection, number>
  direction: SearchDirection | null
  trainingWeeks: number
  trainingCount: number
}

export type Features = [number, number, number, number, number, number, number, number]
export type TrainingRow = { features: Features; outcome: 0 | 1 | 2 }
export type SearchWeek = {
  date: string
  availableAt: number
  rows: TrainingRow[]
}

const clip = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x))
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)
const mean = (values: readonly number[]) => sum(values) / values.length
const logChange = (a: number, b: number) => b === 0
  ? (a === 0 ? 0 : 1)
  : clip(Math.log(Math.max(0.001, a / b)), 1)

/** Only ratios from one complete, ordered response, T−20 through T−1. */
export function searchFeatures(values: readonly number[]): Features | null {
  if (values.length !== 20 || values.some(x => !Number.isFinite(x) || x < 0 || x > 100)) return null
  const recent = mean(values.slice(-5))
  const prev = mean(values.slice(-10, -5))
  const background = mean(values.slice(0, -5))
  if (!(recent > 0 && prev > 0 && background > 0)) return null
  const shift = logChange(recent, background)
  const change = logChange(recent, prev)
  const overall = mean(values)
  const volatility = Math.sqrt(mean(values.map(x => (x - overall) ** 2))) / overall
  return [
    shift, change,
    logChange(mean(values.slice(-3)), mean(values.slice(-5, -3))),
    logChange(values[19], recent),
    mean(values.slice(1).map((x, i) => Math.abs(logChange(x, values[i])))),
    Math.min(1, volatility), Math.abs(shift), Math.abs(change),
  ]
}

function standardize(features: Features, center: number[], scale: number[]) {
  // Limit extrapolation on sudden search spikes and reversals. Apply identically to fits and inference.
  return [1, ...features.map((value, i) => clip((value - center[i]) / scale[i], 1.5))]
}

function probabilities(coefs: number[][], x: number[]): Triple {
  const margins = coefs.map(w => {
    let y = 0
    for (let k = 0; k < x.length; k++) y += w[k] * x[k]
    return y
  })
  const peak = Math.max(...margins)
  const exp = margins.map(value => Math.exp(value - peak))
  const denom = sum(exp)
  return [exp[0] / denom, exp[1] / denom, exp[2] / denom]
}

export type SearchFit = {
  center: number[]
  scale: number[]
  coefs: number[][]
  prior: Triple
  rows: number
}

// Standardization and class frequencies are always fitted inside the training split.
// Fixed L2 penalty and iteration count. No per-theme, per-week or outcome-tuned thresholds.
export function fitSearch(rows: readonly TrainingRow[]): SearchFit | null {
  const n = rows.length
  if (n === 0) return null
  const counts: Triple = [0, 0, 0]
  for (const r of rows) counts[r.outcome]++
  if (counts.some(c => !c)) return null
  const prior: Triple = [counts[0] / n, counts[1] / n, counts[2] / n]
  const center = rows[0].features.map((_, j) => mean(rows.map(r => r.features[j])))
  const scale = center.map((x, j) => Math.max(0.01, Math.sqrt(mean(rows.map(r => (r.features[j] - x) ** 2)))))
  const data = rows.map(r => ({ x: standardize(r.features, center, scale), y: r.outcome }))
  const coefs = prior.map(p => [Math.log(p), ...center.map(() => 0)])
  for (let step = 0; step < 36; step++) {
    const gradient = coefs.map(w => w.map(() => 0))
    for (const { x, y } of data) {
      const q = probabilities(coefs, x)
      for (let i = 0; i < 3; i++) {
        const error = Number(y === i) - q[i]
        for (let j = 0; j < x.length; j++) gradient[i][j] += error * x[j]
      }
    }
    for (let i = 0; i < 3; i++) {
      const w = coefs[i]
      for (let j = 0; j < w.length; j++) {
        w[j] += 0.55 * (gradient[i][j] / n - (j === 0 ? 0 : 0.03 * w[j]))
      }
    }
  }
  if (!coefs.every(w => w.every(Number.isFinite))) return null
  return { center, scale, coefs, prior, rows: n }
}

export function estimateSearch(fit: SearchFit, features: Features) {
  return probabilities(fit.coefs, standardize(features, fit.center, fit.scale))
}

function losses(q: Triple, y: number) {
  const binary = (q[0] - Number(y === 0)) ** 2
  return { binary, total: binary + (q[1] - Number(y === 1)) ** 2 + (q[2] - Number(y === 2)) ** 2 }
}

export function validateSearchWeeks(weeks: readonly SearchWeek[]) {
  const bins = searchDirections.map(() => Array.from({ length: 10 }, () => 0))
  let n = 0, tests = 0, better = 0
  let total = 0, baseline = 0, up = 0, upBaseline = 0
  for (const test of weeks.slice(-8)) {
    const cutoff = Date.parse(test.date + 'T18:00:00+09:00')
    const training = weeks.filter(w => w.date < test.date && w.availableAt <= cutoff)
    if (training.length < 4 || test.rows.length === 0) continue
    const fit = fitSearch(training.flatMap(w => w.rows))
    if (!fit) continue
    let delta = 0
    for (const row of test.rows) {
      const q = estimateSearch(fit, row.features)
      const score = losses(q, row.outcome)
      q.forEach((p, i) => {
        bins[i][Math.min(9, Math.floor(10 * p))] += p - Number(row.outcome === i)
      })
      const base = losses(fit.prior, row.outcome)
      n++
      delta += score.total - base.total
      total += score.total
      baseline += base.total
      up += score.binary
      upBaseline += base.binary
    }
    tests++
    if (delta < 0) better++
  }
  // A gross calibration failure in any of the three displayed classes should stop publication.
  const errors = bins.map(row => n > 0 ? sum(row.map(Math.abs)) / n : 1)
  return {
    n, tests, better, total, baseline, up, upBaseline, errors,
    usable: tests === 8 && n >= 800 && better > tests / 2 && total < baseline &&
      up < upBaseline && errors.every(error => error <= 0.10),
  }
}

export function asPercentages(q: Triple) {
  if (q.some(x => !Number.isFinite(x) || x < 0 || x > 1) || Math.abs(sum(q) - 1) > 1e-9) return null
  const whole = q.map(x => Math.floor(100 * x))
  const remainders = q.map((x, i) => ({ i, remainder: 100 * x - whole[i] }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i)
  const extra = 100 - sum(whole)
  for (let j = 0; j < extra; j++) whole[remainders[j].i]++
  const major = whole.findIndex(n => n > 50)
  return {
    percentages: { up: whole[0], level: whole[1], down: whole[2] },
    direction: major < 0 ? null : searchDirections[major],
  }
}
