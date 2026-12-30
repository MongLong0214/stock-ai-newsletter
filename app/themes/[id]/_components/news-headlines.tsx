'use client'

import { useState, useEffect } from 'react'
import { ExternalLink } from 'lucide-react'

interface NewsArticle {
  title: string
  link: string
  source: string | null
  pubDate: string
}

interface NewsHeadlinesProps {
  articles: NewsArticle[]
}

/** HTML 태그 제거 + 엔티티 디코딩 */
function stripHtml(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
}

/** URL 프로토콜 검증 (XSS 방지) */
function sanitizeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return url
    }
    return '#'
  } catch {
    return '#'
  }
}

/** 상대 시간 포맷: "2시간 전", "3일 전" 등 (클라이언트 전용) */
function formatRelativeDate(dateStr: string, now: number): string {
  const date = new Date(dateStr).getTime()
  const diffMs = now - date

  if (isNaN(diffMs) || diffMs < 0) return '방금'

  const minutes = Math.floor(diffMs / 60_000)
  const hours = Math.floor(diffMs / 3_600_000)
  const days = Math.floor(diffMs / 86_400_000)

  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  if (hours < 24) return `${hours}시간 전`
  if (days < 30) return `${days}일 전`
  return `${Math.floor(days / 30)}개월 전`
}

/** 날짜 폴백: 서버에서는 절대 날짜, 클라이언트에서는 상대 시간 */
function formatDateFallback(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' })
  } catch {
    return ''
  }
}

/** 관련 뉴스 헤드라인 컴포넌트 */
function NewsHeadlines({ articles }: NewsHeadlinesProps) {
  // 클라이언트 마운트 후에만 상대 시간 표시 (hydration mismatch 방지)
  const [clientNow, setClientNow] = useState<number | null>(null)
  useEffect(() => {
    setClientNow(Date.now())
  }, [])

  const [expanded, setExpanded] = useState(false)
  const seen = new Set<string>()
  const sorted = [...articles]
    .sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime())
    .filter(a => {
      const key = stripHtml(a.title).trim()
      if (!key || !Number.isFinite(Date.parse(a.pubDate)) || seen.has(key) || sanitizeUrl(a.link) === '#') return false
      seen.add(key)
      return true
    })
  if (!sorted.length) return null
  return (
    <section className="ta-news">
      <h2>관련 뉴스</h2>
      <div className="ta-rows">
        {(expanded ? sorted : sorted.slice(0, 4)).map(article => (
          <a key={article.link + article.title} className="ta-headline" href={sanitizeUrl(article.link)}
            target="_blank" rel="noopener noreferrer" aria-label={stripHtml(article.title) + ' (새 탭)'}>
            <span>{stripHtml(article.title)}</span>
            <ExternalLink size={14} aria-hidden />
            <small>
              {article.source && article.source + ' · '}
              {clientNow !== null ? formatRelativeDate(article.pubDate, clientNow) : formatDateFallback(article.pubDate)}
            </small>
          </a>
        ))}
      </div>
      {sorted.length > 4 && (
        <button type="button" className="ta-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '뉴스 접기' : '뉴스 더 보기'}
        </button>
      )}
    </section>
  )
}

export default NewsHeadlines
