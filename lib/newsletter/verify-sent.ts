import { siteConfig } from '@/lib/constants/seo/config'
import { isKoreanTradingDate } from '@/lib/tli/trading-calendar'
import {
  DEFAULT_NEWSLETTER_ALERT_EMAIL,
  sendNewsletterAlertEmail,
} from '@/lib/newsletter/alert'
import {
  countActiveSubscribers,
  countDeliveriesByStatus,
  getNewsletterStatus,
  type NewsletterStatusRow,
} from '@/lib/newsletter/status'
import type { NewsletterDeliveryCounts } from '@/lib/newsletter/delivery'

export { type NewsletterStatusRow } from '@/lib/newsletter/status'

export { DEFAULT_NEWSLETTER_ALERT_EMAIL } from '@/lib/newsletter/alert'

const DEFAULT_ACTIONS_URL =
  'https://github.com/MongLong0214/stock-ai-newsletter/actions/workflows/daily-newsletter.yml'

export interface NewsletterAlertEmail {
  readonly apiKey: string
  readonly to: string
  readonly from: string
  readonly subject: string
  readonly text: string
}

interface WatchdogLogger {
  log(message: string): void
  warn(message: string): void
  error(message: string): void
}

type WatchdogEnvironment = Readonly<Record<string, string | undefined>>

export interface NewsletterWatchdogDependencies {
  readonly getTodayKst?: () => string
  readonly isTradingDay?: (date: string) => boolean
  readonly fetchNewsletter?: (date: string) => Promise<NewsletterStatusRow | null>
  readonly countActiveSubscribers?: () => Promise<number>
  readonly countDeliveriesByStatus?: (date: string) => Promise<NewsletterDeliveryCounts>
  readonly sendAlertEmail?: (email: NewsletterAlertEmail) => Promise<void>
  readonly env?: WatchdogEnvironment
  readonly logger?: WatchdogLogger
  readonly now?: () => number
}

// 07:27 KST 발송 뒤 여유를 둔 판정 시작 시각. 이보다 이르면 그날 발송은 아직 판정 대상이 아니다.
const SEND_VERIFY_FROM_KST_MINUTES = 8 * 60
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/**
 * 워치독이 검사할 KST 날짜.
 * WHY: 2026-12-16 GitHub schedule이 17시간 지연돼 01:41 KST에 실행되자 실행 시각의 날짜(아직 발송 전)를
 * 검사해 '발행 파이프라인 미실행' 오경보를 보냈다. 08:00 KST 이전 실행은 직전 날짜의 발송을 검사한다.
 */
export function getWatchdogTargetDateKst(nowMs: number): string {
  const kst = new Date(nowMs + KST_OFFSET_MS)
  const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes()
  if (minutes < SEND_VERIFY_FROM_KST_MINUTES) kst.setUTCDate(kst.getUTCDate() - 1)
  return kst.toISOString().slice(0, 10)
}

function getActionsUrl(env: WatchdogEnvironment): string {
  if (env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY) {
    return `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/workflows/daily-newsletter.yml`
  }
  return DEFAULT_ACTIONS_URL
}

async function reportFatal(input: {
  readonly date: string
  readonly reason: string
  readonly dependencies: NewsletterWatchdogDependencies
}): Promise<1> {
  const env = input.dependencies.env ?? process.env
  const logger = input.dependencies.logger ?? console
  const apiKey = env.SENDGRID_API_KEY
  const from = env.SENDGRID_FROM_EMAIL

  logger.error(`🚨 ${input.date} 뉴스레터 발송 누락: ${input.reason}`)

  if (!apiKey) {
    logger.error('SENDGRID_API_KEY 없음 — 알림 메일을 시도하지 않습니다.')
    return 1
  }
  if (!from) {
    logger.error('SENDGRID_FROM_EMAIL 없음 — 알림 메일을 시도하지 않습니다.')
    return 1
  }

  const actionsUrl = getActionsUrl(env)
  const to = env.NEWSLETTER_ALERT_EMAIL || DEFAULT_NEWSLETTER_ALERT_EMAIL
  const email: NewsletterAlertEmail = {
    apiKey,
    to,
    from,
    subject: `[${siteConfig.serviceName}] ${input.date} 뉴스레터 발송 누락 — ${input.reason}`,
    text: [
      `${siteConfig.serviceName} 뉴스레터 발송 누락 워치독 알림`,
      `KST 날짜: ${input.date}`,
      `원인: ${input.reason}`,
      `조치 링크: ${actionsUrl}`,
    ].join('\n'),
  }

  try {
    let delivered = true
    if (input.dependencies.sendAlertEmail) {
      await input.dependencies.sendAlertEmail(email)
    } else {
      delivered = await sendNewsletterAlertEmail({
        subject: email.subject,
        lines: email.text.split('\n'),
        env,
      })
    }
    if (delivered) logger.log(`📨 발송 누락 알림 메일 전송 완료: ${to}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error(`알림 메일 전송 실패: ${message}`)
  }

  return 1
}

export async function verifyNewsletterSent(
  dependencies: NewsletterWatchdogDependencies = {},
): Promise<0 | 1> {
  const env = dependencies.env ?? process.env
  const logger = dependencies.logger ?? console
  const now = dependencies.now ?? Date.now
  const date = (dependencies.getTodayKst ?? (() => getWatchdogTargetDateKst(now())))()
  const tradingDay = (dependencies.isTradingDay ?? isKoreanTradingDate)(date)

  if (!tradingDay) {
    logger.log(`${date} 휴장일 — 검증 생략`)
    return 0
  }

  let newsletter: NewsletterStatusRow | null
  try {
    newsletter = await (
      dependencies.fetchNewsletter ?? ((targetDate) => getNewsletterStatus(targetDate, env))
    )(date)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return reportFatal({
      date,
      reason: `상태 조회 실패 (${message})`,
      dependencies,
    })
  }

  if (!newsletter) {
    return reportFatal({ date, reason: '발행 파이프라인 미실행', dependencies })
  }
  if (!newsletter.is_sent) {
    let deliveryCounts: NewsletterDeliveryCounts
    try {
      deliveryCounts = await (
        dependencies.countDeliveriesByStatus
        ?? ((targetDate) => countDeliveriesByStatus(targetDate, env))
      )(date)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return reportFatal({
        date,
        reason: `발송 원장 조회 실패 (${message})`,
        dependencies,
      })
    }
    const ledgerRows = Object.values(deliveryCounts).reduce((sum, count) => sum + count, 0)
    const leaseUntil = newsletter.sending_lease_until
      ? Date.parse(newsletter.sending_lease_until)
      : Number.NaN
    const leaseIsFreeOrStale = newsletter.sending_lease_until === null
      || (Number.isFinite(leaseUntil) && leaseUntil < now())
    const reason = ledgerRows > 0 && leaseIsFreeOrStale
      ? `발송 미완료 (재시도 대기: retryable=${deliveryCounts.failedRetryable}, pending=${deliveryCounts.pending})`
      : '준비됐으나 미발송'
    return reportFatal({ date, reason, dependencies })
  }

  logger.log(`✅ ${date} 뉴스레터 발송 확인`)
  try {
    const deliveryCounts = await (
      dependencies.countDeliveriesByStatus
      ?? ((targetDate) => countDeliveriesByStatus(targetDate, env))
    )(date)
    if (deliveryCounts.unknown > 0 || deliveryCounts.failedTerminal > 0) {
      logger.warn(
        `⚠️ ${date} 뉴스레터 delivery 경고: unknown=${deliveryCounts.unknown}, failed_terminal=${deliveryCounts.failedTerminal}`,
      )
    }
  } catch (error) {
    logger.warn(
      `⚠️ 발송 원장 조회 실패: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (newsletter.subscriber_count === 0) {
    logger.warn(`⚠️ ${date} 뉴스레터 subscriber_count=0 입니다.`)
  }
  if (newsletter.picks_source !== 'code') {
    logger.warn(
      `⚠️ ${date} 뉴스레터는 발송됐지만 picks_source=${newsletter.picks_source ?? 'null'} 입니다.`,
    )
  }
  try {
    const activeSubscriberCount = await (
      dependencies.countActiveSubscribers ?? (() => countActiveSubscribers(env))
    )()
    if (
      newsletter.subscriber_count !== null
      && newsletter.subscriber_count < activeSubscriberCount
    ) {
      logger.warn(
        `⚠️ subscriber_count(${newsletter.subscriber_count}) < active subscribers(${activeSubscriberCount})`,
      )
    }
  } catch (error) {
    logger.warn(
      `⚠️ 활성 구독자 수 조회 실패: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  return 0
}
