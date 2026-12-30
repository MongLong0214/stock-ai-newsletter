/** 테마 상세 헤더 — 타이틀, 뱃지, 키워드, 메트릭, 점수 구성, 주요 종목 */
'use client'

import { useEffect, useMemo, useState } from 'react'
import { useReducedMotion, motion } from 'framer-motion'
import { Zap, Hash } from 'lucide-react'
import StageBadge from '@/components/tli/stage-badge'
import LifecycleScore from '@/components/tli/lifecycle-score'
import { GlassCard } from '@/components/tli/glass-card'
import { daysBetween } from '@/lib/tli/normalize'
import type { ThemeDetail } from '@/lib/tli/types'
import MetricGrid from './metric-grid'
import ScoreComponents from './score-components'
import TopMovers from './top-movers'

const MAX_VISIBLE_KEYWORDS = 8

interface DetailHeaderProps {
  theme: ThemeDetail
  liveStatus: 'idle' | 'loading' | 'success' | 'error'
}

function DetailHeader({ theme, liveStatus }: DetailHeaderProps) {
  const shouldReduceMotion = useReducedMotion()

  // 서버 렌더와 하이드레이션 결과가 같도록 첫 렌더는 점수 산출 시각 기준, 마운트 후 현재 시각 기준으로 센다
  const [clientNow, setClientNow] = useState<string | null>(null)
  useEffect(() => {
    setClientNow(new Date().toISOString())
  }, [])

  const themeAge = useMemo(() => {
    if (!theme.firstSpikeDate) return null
    return daysBetween(theme.firstSpikeDate, clientNow ?? theme.score.updatedAt)
  }, [theme.firstSpikeDate, theme.score.updatedAt, clientNow])

  const visibleKeywords = useMemo(() => {
    const seen = new Set<string>()
    const deduped: string[] = []

    for (const keyword of theme.keywords) {
      const normalized = keyword.trim()
      if (!normalized || seen.has(normalized)) continue
      seen.add(normalized)
      deduped.push(normalized)
    }

    return deduped.slice(0, MAX_VISIBLE_KEYWORDS)
  }, [theme.keywords])

  const uniqueKeywordCount = useMemo(() => {
    return new Set(
      theme.keywords.map((keyword) => keyword.trim()).filter(Boolean),
    ).size
  }, [theme.keywords])

  return (
    <GlassCard className="p-4 sm:p-6 mb-6 sm:mb-8">
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        {/* ── Row 1: 타이틀 + 게이지 ──────────────────────────────── */}
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 sm:gap-6">
          <div className="flex-1 min-w-0">
            <div className="flex items-center flex-wrap gap-2 sm:gap-3 mb-2">
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black">{theme.name}</h1>
              {theme.score.observed !== false && <StageBadge stage={theme.score.stage} showIcon size="md" />}
              {theme.score.isReigniting && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-mono">
                  <Zap className="w-3 h-3" />
                  재점화
                </span>
              )}
            </div>
            {theme.nameEn && <p className="text-slate-500 text-lg">{theme.nameEn}</p>}
            {theme.description && <p className="text-slate-400 mt-2 max-w-2xl text-sm">{theme.description}</p>}

            {/* 키워드 태그 */}
            {visibleKeywords.length > 0 && (
              <div className="flex items-center flex-wrap gap-1.5 mt-3">
                <Hash className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                {visibleKeywords.map((keyword, i) => (
                  <motion.span
                    key={keyword}
                    initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.05, duration: 0.3 }}
                    className="px-2 py-0.5 rounded-md bg-slate-800/40 border border-slate-700/40 text-[10px] font-mono text-slate-400 hover:border-emerald-500/40 hover:text-emerald-400 transition-colors"
                  >
                    {keyword}
                  </motion.span>
                ))}
                {uniqueKeywordCount > visibleKeywords.length && (
                  <span className="text-[10px] font-mono text-slate-600">+{uniqueKeywordCount - visibleKeywords.length}</span>
                )}
              </div>
            )}

            <MetricGrid theme={theme} themeAge={themeAge} />
          </div>

          <div className="flex-shrink-0">
            {theme.score.observed === false ? <p className="text-sm text-slate-400">점수 관측 없음</p> : (
              <>
                <LifecycleScore score={theme.score.value} stage={theme.score.stage}
                  change24h={theme.score.hasDailyChange === false ? undefined : theme.score.change24h} size="lg" />
                <p className="mt-2 text-center text-xs text-slate-400">점수 기준일 {theme.score.updatedAt.slice(0, 10)}</p>
              </>
            )}
          </div>
        </div>

        {/* ── Row 2: 점수 구성 + 주요 종목 ───────────────────────── */}
        <div className="mt-6 pt-6 border-t border-slate-700/40 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {theme.score.observed !== false && <ScoreComponents components={theme.score.components} />}
          <TopMovers stocks={theme.stocks} liveStatus={liveStatus} />
        </div>
      </motion.div>
    </GlassCard>
  )
}

export default DetailHeader
