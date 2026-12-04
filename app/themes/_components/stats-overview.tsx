'use client'

import { motion } from 'framer-motion'
import { Flame, Rocket, BarChart3, Layers, Activity } from 'lucide-react'
import { STAGE_CONFIG } from '@/lib/tli/types'
import type { ThemeRanking } from '@/lib/tli/types'
import { cn } from '@/lib/utils'
import Link from 'next/link'

interface StatsOverviewProps {
  summary: ThemeRanking['summary']
  /** 노출 테마 관련주 평균 등락률(%) — 없으면 항목을 숨긴다 */
  avgStockChange: number | null
}

const SEPARATOR_BEFORE_CLASSES = 'before:absolute before:top-1/2 before:h-10 before:w-px before:-translate-y-1/2 before:bg-white/10 before:hidden lg:before:block lg:before:-left-3'

/** 테마 요약 통계 바 컴포넌트 */
function StatsOverview({ summary, avgStockChange }: StatsOverviewProps) {
  const stageEntries = Object.entries(summary.byStage).filter(
    ([stage]) => stage !== 'Dormant'
  )

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1 }}
      className="mb-8"
    >
      <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-5 shadow-[0_4px_30px_rgba(0,0,0,0.3)]">
        <div className="flex flex-wrap items-center gap-4 overflow-x-clip px-2 -mx-2 lg:gap-6">
          {/* 총 테마 수 */}
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/20">
              <Layers className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-mono uppercase tracking-wider">Active</p>
              <p className="text-lg font-bold text-white font-mono">{summary.totalThemes}</p>
              <p className="text-[10px] text-slate-500 font-mono">추적 {summary.trackedThemes}</p>
            </div>
          </div>

          {/* 단계별 카운트 */}
          {stageEntries.length > 0 && (
            <div className={cn('relative flex items-center gap-3 flex-wrap sm:before:block sm:before:-left-2 sm:before:-translate-x-px lg:before:translate-x-0', SEPARATOR_BEFORE_CLASSES)}>
              {stageEntries.map(([stage, count]) => {
                const config = STAGE_CONFIG[stage as keyof typeof STAGE_CONFIG]
                if (!config) return null
                return (
                  <div
                    key={stage}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium',
                      config.bg,
                      config.border,
                      config.text
                    )}
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: config.color }}
                    />
                    <span>{config.label}</span>
                    <span className="font-mono font-bold">{count}</span>
                  </div>
                )
              })}
            </div>
          )}

          {/* 주도 테마 */}
          {summary.hottestTheme && (
            <Link href={`/themes/${summary.hottestTheme.id}`} className={cn('relative flex items-center gap-2 hover:opacity-80 transition-opacity', SEPARATOR_BEFORE_CLASSES)}>
              <div
                className="flex items-center justify-center w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/20"
                style={{ boxShadow: '0 0 12px rgba(245, 158, 11, 0.15)' }}
              >
                <Flame className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-mono uppercase tracking-wider">Hottest</p>
                <p className="text-sm font-bold text-amber-400">
                  {summary.hottestTheme.name}
                  <span className="ml-1.5 font-mono text-amber-300">
                    {Math.round(summary.hottestTheme.score)}
                  </span>
                </p>
              </div>
            </Link>
          )}

          {/* 급상승 테마 */}
          {summary.surging && (
            <Link href={`/themes/${summary.surging.id}`} className={cn('relative flex items-center gap-2 hover:opacity-80 transition-opacity', SEPARATOR_BEFORE_CLASSES)}>
              <div
                className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/20"
                style={{ boxShadow: '0 0 12px rgba(16, 185, 129, 0.15)' }}
              >
                <Rocket className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-mono uppercase tracking-wider">급상승</p>
                <p className="text-sm font-bold text-emerald-400">
                  {summary.surging.name}
                  <span className="ml-1.5 font-mono text-emerald-300">
                    +{summary.surging.change7d.toFixed(1)}
                  </span>
                </p>
              </div>
            </Link>
          )}

          {/* 평균 점수 */}
          <div className={cn('relative flex items-center gap-2', SEPARATOR_BEFORE_CLASSES)}>
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/20">
              <BarChart3 className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-mono uppercase tracking-wider">Avg Score</p>
              <p className="text-lg font-bold text-sky-400 font-mono">{summary.avgScore.toFixed(1)}</p>
            </div>
          </div>

          {/* 테마주 등락 */}
          {avgStockChange != null && (
            <div className={cn('relative flex items-center gap-2', SEPARATOR_BEFORE_CLASSES)}>
              <div
                className={cn(
                  'flex items-center justify-center w-8 h-8 rounded-lg border',
                  avgStockChange > 0 && 'bg-emerald-500/15 border-emerald-500/20',
                  avgStockChange < 0 && 'bg-red-500/15 border-red-500/20',
                  avgStockChange === 0 && 'bg-slate-500/15 border-slate-500/20'
                )}
              >
                <Activity
                  className={cn(
                    'w-4 h-4',
                    avgStockChange > 0 && 'text-emerald-400',
                    avgStockChange < 0 && 'text-red-400',
                    avgStockChange === 0 && 'text-slate-400'
                  )}
                />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-mono uppercase tracking-wider">테마주 등락</p>
                <p
                  className={cn(
                    'text-lg font-bold font-mono',
                    avgStockChange > 0 && 'text-emerald-400',
                    avgStockChange < 0 && 'text-red-400',
                    avgStockChange === 0 && 'text-slate-300'
                  )}
                >
                  {avgStockChange > 0 ? '+' : ''}{avgStockChange.toFixed(2)}%
                </p>
                <p className="text-[10px] text-slate-500 font-mono">관련주 평균</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

export default StatsOverview
