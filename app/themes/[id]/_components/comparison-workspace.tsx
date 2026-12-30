'use client'

import LifecycleCurve from '@/components/tli/lifecycle-curve'

interface ComparisonWorkspaceProps {
  themeName: string
  currentData: Array<{ date: string; score: number }>
  newsTimeline?: Array<{ date: string; count: number }>
  interestTimeline?: Array<{ date: string; value: number }>
  shouldReduceMotion?: boolean
}

export default function ComparisonWorkspace({ themeName, currentData, newsTimeline, interestTimeline }: ComparisonWorkspaceProps) {
  return (
    <div className="ta-chart">
      <LifecycleCurve currentData={currentData} currentLabel={themeName + ' (현재)'}
        newsTimeline={newsTimeline} interestTimeline={interestTimeline} height="100%" />
    </div>
  )
}
