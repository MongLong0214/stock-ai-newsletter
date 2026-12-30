import { sleep } from '../shared/utils'
import { canonicalJsonV1Sha256 } from '../../../lib/tli/canonical-json'
import { ANCHOR_KEYWORD } from './datalab-anchor'
import {
  buildInterestCollectionRun,
  type InterestObservationInput,
  forecastInterestRunWindow,
  keywordGroupSha256,
  resolveThemeKeywordGroup,
} from './collection-run-contract'
import type { CollectionReport } from './collection-report'
import { appendCollectionRun } from './collection-run-store'
import {
  callNaverDatalab,
  datalabFailureReason,
  toDatalabRequestPayload,
  toDatalabResponsePayload,
  type NaverDatalabRequest,
  type NaverDatalabResponse,
} from './naver-datalab-api'
import {
  ANCHOR_GROUP_NAME,
  resolveDatalabAnchor,
  toInterestObservations,
} from './naver-datalab-observations'
import { appendFailedInterestRun, INTEREST_CONTRACT_VERSION } from './naver-datalab-run'
import {
  isDatalabForceRefresh,
  isReusableRun,
  parseReusableDatalabResponse,
} from './naver-datalab-reuse'
import { isDatalabAnchorEnabled } from './naver-datalab-settings'
import type { DatalabCollectionOptions, DatalabTheme } from './naver-datalab-types'

// A persisted response can be complete even when the source omits trading days.
// This is a quality signal, not a change to the immutable response or retry policy.
const emptyCoverage = () => ({
  fullWindow: 0, sparse: 0, stale: 0, empty: 0, skippedKeywords: 0, roundedFlatButMoving: 0,
})

export interface ForecastCollectionReport extends CollectionReport {
  readonly forecastCoverage: Readonly<ReturnType<typeof emptyCoverage>>
}

function recordCoverage(
  coverage: ReturnType<typeof emptyCoverage>,
  observations: readonly InterestObservationInput[],
  expectedDates: readonly string[],
) {
  const observed = new Set(observations.map(o => o.trading_date))
  if (!observed.size) coverage.empty++
  else if (!observed.has(expectedDates[expectedDates.length - 1])) coverage.stale++
  else if (observed.size !== expectedDates.length || !expectedDates.every(date => observed.has(date))) coverage.sparse++
  else {
    coverage.fullWindow++
    if (observations.every(o => o.raw_value === observations[0].raw_value)
      && observations.some(o => o.normalized !== observations[0].normalized)) coverage.roundedFlatButMoving++
  }
}

export const collectForecastInterestRuns = async (
  themes: DatalabTheme[],
  baseDate: string,
  options: DatalabCollectionOptions = {},
): Promise<ForecastCollectionReport> => {
  const anchorEnabled = isDatalabAnchorEnabled()
  const { startDate, endDate, tradingDates } = forecastInterestRunWindow(baseDate)
  const forecastCoverage = emptyCoverage()
  console.log(`\n🔒 forecast interest run 수집 (${startDate} ~ ${endDate}, ${themes.length}개 테마)`)

  let requested = 0
  let reused = 0
  let succeeded = 0
  let failed = 0
  let persistenceFailed = 0
  const forceRefresh = options.forceRefresh ?? isDatalabForceRefresh()
  const apiCall = options.callDatalab
    ?? ((request: NaverDatalabRequest) => callNaverDatalab(request, { reserveAttempt: options.reserveAttempt }))

  for (const theme of themes) {
    if (theme.naverKeywords.length === 0) {
      forecastCoverage.skippedKeywords++
      continue
    }
    const spec = resolveThemeKeywordGroup(theme)
    const keywordGroups = anchorEnabled
      ? [
          { groupName: ANCHOR_GROUP_NAME, keywords: [ANCHOR_KEYWORD] },
          { groupName: spec.group_name, keywords: [...spec.keywords] },
        ]
      : [{ groupName: spec.group_name, keywords: [...spec.keywords] }]
    const request: NaverDatalabRequest = { startDate, endDate, timeUnit: 'date', keywordGroups }
    const requestPayload = toDatalabRequestPayload(request)
    const requestSha256 = canonicalJsonV1Sha256(requestPayload)
    const keywordGroupHash = keywordGroupSha256(spec)
    const requestedThemes = [{ themeId: theme.id, groupName: spec.group_name }]
    const requestedAt = new Date().toISOString()

    let response: NaverDatalabResponse | undefined
    let reusedRunId: string | null = null
    const reusableRun = forceRefresh ? undefined : options.reuseRuns?.get(requestSha256)
    if (
      reusableRun
      && options.previousTradingDate
      && isReusableRun(reusableRun, { requestWindowEnd: endDate, previousTradingDate: options.previousTradingDate })
    ) {
      try {
        response = parseReusableDatalabResponse(reusableRun)
        reusedRunId = reusableRun.id
        reused++
        console.log(`   ♻️ 재사용: ${theme.name} (${reusableRun.id})`)
      } catch (error: unknown) {
        console.warn(`   ⚠️ ${theme.name} 저장 응답 복원 실패 — 새 요청으로 대체:`, error instanceof Error ? error.message : String(error))
      }
    }

    if (!response) {
      requested++
      try {
        response = await apiCall(request)
      } catch (error: unknown) {
        failed++
        const persisted = await appendFailedInterestRun({
          startDate,
          endDate,
          requestPayload,
          keywordGroupHash,
          requestedThemes,
          requestedAt,
          failureSummary: {
            reason: datalabFailureReason(error),
            message: error instanceof Error ? error.message : String(error),
          },
          transport: options.transport,
        })
        if (!persisted) persistenceFailed++
        await sleep(1000)
        continue
      }
    }

    try {
      const collectedAt = new Date().toISOString()
      const anchorScaleFactor = resolveDatalabAnchor(response, anchorEnabled)
      const themeResult = response.results.find((result) => result.title === spec.group_name)
      const themeMax = Math.max(...(themeResult?.data.map((point) => point.ratio) ?? []), 0)
      const append = buildInterestCollectionRun({
        contractVersion: INTEREST_CONTRACT_VERSION,
        requestWindowStart: startDate,
        requestWindowEnd: endDate,
        requestPayload,
        responsePayload: toDatalabResponsePayload(response),
        keywordGroupHash,
        requestedThemes,
        observations: themeResult
          ? toInterestObservations({ themeId: theme.id, points: themeResult.data, themeMax, anchorScaleFactor })
          : [],
        respondedThemeIds: themeResult ? [theme.id] : [],
        timestamps: { requestedAt, collectedAt, completedAt: new Date().toISOString() },
      })

      if (reusedRunId === null) {
        await appendCollectionRun(append, options.transport)
        if (append.run.status === 'complete') succeeded++
        else failed++
      }
      if (append.run.status === 'complete') recordCoverage(forecastCoverage, append.observations, tradingDates)
    } catch (error: unknown) {
      if (reusedRunId === null) {
        failed++
        persistenceFailed++
        console.error(
          `   ❌ ${theme.name} forecast interest run append 실패:`,
          error instanceof Error ? error.message : String(error),
        )
      } else {
        failed++
        console.error(
          `   ❌ ${theme.name} 재사용 응답 처리 실패:`,
          error instanceof Error ? error.message : String(error),
        )
      }
    }

    if (reusedRunId === null) await sleep(1000)
  }

  console.log(`   ✅ forecast interest run 요청 ${requested}건, 재사용 ${reused}건, 성공 ${succeeded}건, 실패 ${failed}건`)
  const { fullWindow, sparse, stale, empty, skippedKeywords, roundedFlatButMoving } = forecastCoverage
  console.log(`   📊 전망 입력 ${tradingDates.length}거래일 충족 ${fullWindow}건 (반올림 시 변동 소실 ${roundedFlatButMoving}건), 중간 누락 ${sparse}건, 최신일 누락 ${stale}건, 빈 응답 ${empty}건, 검색어 없음 ${skippedKeywords}건`)
  return { requested, ...(reused > 0 ? { reused } : {}), succeeded, failed, persistenceFailed, forecastCoverage }
}
