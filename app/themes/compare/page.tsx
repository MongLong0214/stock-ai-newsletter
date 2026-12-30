import './comparison.css'
import { Suspense } from 'react'
import type { Metadata } from 'next'
import { siteConfig } from '@/lib/constants/seo/config'
import ComparisonScreen from './_components/comparison-screen'

export const metadata: Metadata = {
  title: '테마 비교',
  description: '어느 테마가 앞서는지, 점수 격차가 어떻게 바뀌었는지, 한쪽에만 있는 종목은 무엇인지 비교합니다.',
  alternates: { canonical: `${siteConfig.domain}/themes/compare` },
  robots: { index: false, follow: true },
}

export default function ComparePage() {
  return (
    <Suspense fallback={<p role="status" className="min-h-screen bg-black px-6 pt-32 text-center text-slate-300">비교 화면을 준비하고 있습니다.</p>}>
      <ComparisonScreen />
    </Suspense>
  )
}
