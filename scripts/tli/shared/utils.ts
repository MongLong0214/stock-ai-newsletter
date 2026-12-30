import { getKSTDateString } from '@/lib/tli/date-utils'

/** 지정 시간만큼 대기 */
export function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

const TRANSIENT_NETWORK_ERROR =
  /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|timeout/i

export function isTransientNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return TRANSIENT_NETWORK_ERROR.test(String(error))
  // Supabase can return a plain { message, code }. Node fetch may put the cause on the Error.
  const { message, code, cause } = error as { message?: unknown; code?: unknown; cause?: unknown }
  const reason = cause && typeof cause === 'object' && 'code' in cause ? cause.code : null
  return [message, code, reason].some(value => typeof value === 'string' && TRANSIENT_NETWORK_ERROR.test(value))
}

/** 재시도 로직이 포함된 API 호출 래퍼 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  context = 'API call',
  options: { readonly shouldRetry?: (error: unknown) => boolean } = {},
): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn()
    } catch (error: unknown) {
      console.error(`   ${context} 시도 ${attempt}/${retries} 실패:`, error instanceof Error ? error.message : String(error))
      if (options.shouldRetry?.(error) === false) throw error
      if (attempt === retries) throw error
      await sleep(1000 * Math.pow(2, attempt - 1))
    }
  }
  throw new Error(`${context}: 모든 재시도 실패`)
}

/** KST 기준 현재 날짜 (YYYY-MM-DD)
 * NOTE: 정규 버전은 lib/tli/date-utils.ts — scripts는 빌드 설정 차이로 별도 유지 */
export function getKSTDate(): string {
  return getKSTDateString()
}

/** N일 전 날짜 (YYYY-MM-DD, KST) */
export function daysAgo(n: number): string {
  return getKSTDateString(-n)
}
