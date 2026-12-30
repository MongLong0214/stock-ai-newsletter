import { describe, expect, it } from 'vitest'
import type { SearchFit } from '@/lib/tli/search-outlook'
import { buildBoard, outlookBaseDate, trainOutlook } from './load-outlook'
import { closeTime, decodeWeek, observationDays, type ExactLabel } from './decode'

const date = '2026-12-30'
const hash = 'a'.repeat(64)
const origin = {
  origin_date: date, forecast_origin_manifest_id: 'origin', usable_theme_count: 1,
  evaluated_at: '2027-01-13T09:00:00+09:00',
}
const source = {
  source: 'naver_datalab', status: 'complete', contract_version: 'tli-interest-v1', keyword_group_hash: hash,
}
function fixture(): ExactLabel {
  return {
    theme_id: 'theme', keyword_epoch: 1, forecast_keyword_group_sha256: hash,
    base_date: date, forecast_origin_manifest_id: 'origin',
    past_dates: ['2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30'],
    future_dates: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    g_log_ratio: Math.log(1.1), y_binary: true, finalized_at: '2027-01-11T18:00:00+09:00',
    input: {
      ...source, completed_at: '2026-12-30T09:02:00+09:00', source_max_date: '2026-12-29',
      observations: observationDays(date).map((trading_date, index) => ({
        theme_id: 'theme', keyword_epoch: 1, trading_date, normalized: index + 15,
      })).reverse(),
    },
    outcome: { ...source, completed_at: '2027-01-11T10:00:00+09:00' },
  }
}
const fit: SearchFit = {
  center: Array(8).fill(0), scale: Array(8).fill(1), prior: [.2, .6, .2], rows: 3461,
  coefs: [0, 1, 0].map(x => [x, ...Array(8).fill(0)]),
}
const model = { fit, weeks: 18, identities: { theme: { hash, epoch: 1 } } }
const theme = { id: 'theme', keyword_epoch: 1 }
const cutoff = closeTime(date)

describe('전망 입력의 시점과 출처', () => {
  it('연말 휴장과 주말에도 마지막 거래일 이후 정확히 5거래일을 본다', () => {
    for (const day of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']) {
      expect(outlookBaseDate(day)).toBe(date)
    }
    expect(outlookBaseDate('2027-01-04')).toBe('2027-01-04')
    const { theme: result } = buildBoard(model, date, [theme], [fixture().input], cutoff)
    expect(result).toMatchObject({
      startDate: '2027-01-04', endDate: '2027-01-08', observedThrough: '2026-12-29',
      trainingCount: 3461, direction: 'level', percentages: { up: 21, level: 58, down: 21 },
    })
    expect(JSON.stringify(result)).not.toMatch(/keyword|hash|coefs|observations|theme_id/)
  })
  it('당일 수집 전이나 비활성 테마, 검색어 변경 시 추정하지 않는다', () => {
    const { input } = fixture()
    expect(buildBoard(model, date, [theme], [input], Date.parse(date + 'T08:00:00+09:00'))).toEqual({})
    expect(buildBoard(model, date, [], [input], cutoff)).toEqual({})
    expect(buildBoard(model, date, [{ ...theme, keyword_epoch: 2 }], [input], cutoff)).toEqual({})
    expect(buildBoard(model, date, [theme], [{ ...input, keyword_group_hash: 'b'.repeat(64) }], cutoff)).toEqual({})
  })
  it.each([
    [1.1, 0], [1.099, 1], [1, 1], [.901, 1], [.9, 2], [.6, 2],
  ])('비율 %s의 경계를 포함한다', (ratio, expected) => {
    const label = { ...fixture(), g_log_ratio: Math.log(ratio), y_binary: ratio >= 1.10 }
    const week = decodeWeek(origin, [label])
    expect(week.rows[0].outcome).toBe(expected)
    expect(week.availableAt).toBe(Date.parse(origin.evaluated_at))
    expect(trainOutlook([week], cutoff)).toBeNull()
  })
  const bad: Record<string, (l: ExactLabel) => void> = {
    '중복일': l => { l.input.observations[0] = l.input.observations[1] },
    '다른 테마': l => { l.input.observations[0].theme_id = 'other' },
    '다른 시점': l => { l.input.completed_at = date + 'T18:01:00+09:00' },
    '오래된 응답': l => { l.input.source_max_date = '2026-12-24' },
    '과거 날짜': l => { l.past_dates.pop() },
    '미래 날짜': l => { l.future_dates[0] = '2027-01-01' },
    '출처 변경': l => { l.outcome.source = 'news' },
    '교차 검색어': l => { l.outcome.keyword_group_hash = 'b'.repeat(64) },
    '결과 선반영': l => { l.outcome.completed_at = '2027-01-05T18:00:00+09:00' },
    '잘못된 확정': l => { l.finalized_at = l.input.completed_at },
    '다른 주의 라벨': l => { l.forecast_origin_manifest_id = 'other' },
    '상승값 불일치': l => { l.y_binary = false },
    '비정상 변화율': l => { l.g_log_ratio = NaN },
  }
  for (const [issue, corrupt] of Object.entries(bad)) {
    it(issue + '가 있는 학습을 거부한다', () => {
      const row = fixture()
      corrupt(row)
      expect(() => decodeWeek(origin, [row])).toThrow()
    })
  }
  it('분모가 줄어든 주와 복제 행은 쓰지 않는다', () => {
    const duplicate = { ...origin, usable_theme_count: 2 }
    expect(() => decodeWeek(duplicate, [fixture()])).toThrow()
    expect(() => decodeWeek(duplicate, [fixture(), fixture()])).toThrow()
  })
})
