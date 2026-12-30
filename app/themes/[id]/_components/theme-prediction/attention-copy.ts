import type { AttentionBrief, AttentionDirection, AttentionHistory } from '@/lib/tli/attention-brief'
import { isCalendarDay } from '@/lib/tli/date-utils'
import type { PredictionApiItem } from '@/lib/tli/predictions-v3-contract'
import { isKoreanTradingDate } from '@/lib/tli/trading-calendar'

export const labels = { up: '상승', level: '보합', down: '하락' } as const

export function currentTitle({ direction, previous, recent, reversal, spike }: AttentionBrief) {
  if (spike) return '하루 급증이 평균을 끌어올렸어요'
  if (reversal === 'up') return '마지막 날 반등했어요'
  if (reversal === 'down') return '마지막 날 꺾였어요'
  if (direction === 'up') {
    if (recent === 'down') return '올랐지만 최근엔 꺾였어요'
    if (recent === 'level') return '오른 뒤 비슷한 수준이에요'
    if (previous === 'down') return '하락에서 상승으로 돌아섰어요'
    return previous === 'up' ? '상승세가 이어졌어요' : '관심이 늘었어요'
  }
  if (direction === 'down') {
    if (recent === 'up') return '내렸지만 최근엔 반등했어요'
    if (recent === 'level') return '내린 뒤 비슷한 수준이에요'
    if (previous === 'up') return '상승에서 하락으로 돌아섰어요'
    return previous === 'down' ? '하락세가 이어졌어요' : '관심이 줄었어요'
  }
  if (recent === 'up') return '보합권이지만 최근엔 늘었어요'
  if (recent === 'down') return '보합권이지만 최근엔 줄었어요'
  if (previous === 'up') return '상승세가 멈췄어요'
  if (previous === 'down') return '하락세가 멈췄어요'
  return '비슷한 수준을 유지했어요'
}

export function observedChange(pct: number) {
  const absolute = Math.abs(pct)
  if (absolute < 0.05) return '거의 같아요'
  const value = absolute < 10 && absolute >= 9.95 ? '10% 미만'
    : absolute >= 1000 ? '1,000% 이상' : absolute.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '%'
  return value + (pct > 0 ? ' 증가' : ' 감소')
}

export function historyResult(history: AttentionHistory) {
  const directions: AttentionDirection[] = ['up', 'level', 'down']
  const majority = directions.find(d => history[d] * 2 > history.total)
  return majority
    ? { direction: majority, text: history.total + '번 중 ' + history[majority] + '번 ' + labels[majority] }
    : { direction: null, text: '방향이 엇갈렸어요' }
}

// Do not turn 1 − P(rise) into a decline forecast, or use stale data from another theme.
export function availableForecast(row: PredictionApiItem | null | undefined, themeId: string, finalized: string) {
  if (!row || row.abstain !== false || row.themeId?.toLowerCase() !== themeId.toLowerCase()
    || !isCalendarDay(row.predictionDate) || !isKoreanTradingDate(row.predictionDate)
    || row.predictionDate !== finalized) return null
  const { pRise: p, ciLower: low, ciUpper: high } = row
  if (p == null || low == null || high == null || ![p, low, high].every(Number.isFinite)
    || low < 0 || high > 1 || low > p || high < p) return null
  const pct = (n: number) => n > 0 && n < 0.005 ? '1% 미만'
    : n < 1 && n >= 0.995 ? '99% 초과' : Math.round(n * 100) + '%'
  const summary = low > 0.5 ? '관심이 커질 가능성이 높아요'
    : high < 0.5 ? '뚜렷한 상승 가능성은 낮아요' : '상승 여부는 불확실해요'
  const interval = Math.floor(low * 100 + 1e-10) + '–' + Math.ceil(high * 100 - 1e-10) + '%'
  return { date: row.predictionDate, label: pct(p), interval, summary }
}
