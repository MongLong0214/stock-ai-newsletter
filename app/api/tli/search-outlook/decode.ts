import { isCalendarDay } from '@/lib/tli/date-utils'
import { addKoreanTradingDays, getKoreanTradingDateWindow, isKoreanTradingDate } from '@/lib/tli/trading-calendar'
import { searchFeatures, type SearchWeek, type TrainingRow } from '@/lib/tli/search-outlook'

type Observation = {
  theme_id: string
  keyword_epoch: number
  trading_date: string
  normalized: number
}

type Source = {
  source: string
  status: string
  contract_version: string
  keyword_group_hash: string
  completed_at: string
}

export type InputRun = Source & {
  source_max_date: string
  observations: Observation[]
}

export type ExactLabel = {
  theme_id: string
  keyword_epoch: number
  base_date: string
  forecast_origin_manifest_id: string
  forecast_keyword_group_sha256: string
  past_dates: string[]
  future_dates: string[]
  g_log_ratio: number
  y_binary: boolean
  finalized_at: string
  input: InputRun
  outcome: Source
}

export type Origin = {
  origin_date: string
  forecast_origin_manifest_id: string
  evaluated_at: string
  usable_theme_count: number
}

export type Identity = { epoch: number; hash: string }
export type DecodedWeek = SearchWeek & { identities: Record<string, Identity> }

export function closeTime(date: string) {
  return Date.parse(date + 'T18:00:00+09:00')
}

export function observationDays(baseDate: string) {
  return getKoreanTradingDateWindow({ baseDate, startOffset: -20, endOffset: -1 })
}

function complete(run: Source, hash: string) {
  return run?.source === 'naver_datalab' && run.status === 'complete' &&
    run.contract_version === 'tli-interest-v1' && /^[a-f0-9]{64}$/.test(hash) &&
    run.keyword_group_hash === hash
}

// Rows from different DataLab responses are on different scales. Never stitch them.
export function decodeInput(run: InputRun, days: string[], theme: string, key: Identity, cutoff: number) {
  if (!complete(run, key.hash) || run.source_max_date !== days[19] ||
      !(Date.parse(run.completed_at) <= cutoff) ||
      !(Date.parse(run.completed_at) >= Date.parse(days[19] + 'T00:00:00+09:00')) ||
      !Number.isInteger(key.epoch) || key.epoch < 1 ||
      !Array.isArray(run.observations) || run.observations.length !== 20) return null
  const observations = [...run.observations].sort((a, b) => a.trading_date.localeCompare(b.trading_date))
  if (observations.some((o, i) => o.trading_date !== days[i] || o.theme_id !== theme ||
    o.keyword_epoch !== key.epoch)) return null
  return searchFeatures(observations.map(o => o.normalized))
}

function sameDays(days: string[], expected: string[]) {
  return Array.isArray(days) && days.length === expected.length && days.every((day, i) => day === expected[i])
}

export function decodeWeek(origin: Origin, labels: ExactLabel[]): DecodedWeek {
  const date = origin.origin_date
  if (!isCalendarDay(date) || !isKoreanTradingDate(date) || !Number.isFinite(Date.parse(origin.evaluated_at)) ||
      !(origin.usable_theme_count > 0) || labels.length > origin.usable_theme_count ||
      labels.length < origin.usable_theme_count * 0.95) throw new Error('Incomplete outlook week')
  const days = observationDays(date)
  const past = [...days.slice(-4), date]
  const future = getKoreanTradingDateWindow({ baseDate: date, startOffset: 1, endOffset: 5 })
  const earliestOutcome = Date.parse(addKoreanTradingDays(date, 5) + 'T00:00:00+09:00')
  const rows: TrainingRow[] = []
  const identities: Record<string, Identity> = {}
  let availableAt = Date.parse(origin.evaluated_at)
  for (const label of labels) {
    const key = { hash: label.forecast_keyword_group_sha256, epoch: label.keyword_epoch }
    const features = decodeInput(label.input, days, label.theme_id, key, closeTime(date))
    const finalized = Date.parse(label.finalized_at)
    const collected = Date.parse(label.outcome?.completed_at)
    const g = label.g_log_ratio
    if (!features || identities[label.theme_id] || label.base_date !== date ||
        label.forecast_origin_manifest_id !== origin.forecast_origin_manifest_id ||
        !sameDays(label.past_dates, past) || !sameDays(label.future_dates, future) ||
        !complete(label.outcome, key.hash) || !(earliestOutcome <= collected && collected <= finalized) ||
        !Number.isFinite(g) || Math.abs(g) > 1.5 || label.y_binary !== (g >= Math.log(1.1))) {
      throw new Error('Inconsistent outlook label')
    }
    identities[label.theme_id] = key
    availableAt = Math.max(availableAt, finalized)
    rows.push({ features, outcome: label.y_binary ? 0 : g <= Math.log(0.9) ? 2 : 1 })
  }
  return { date, rows, availableAt, identities }
}
