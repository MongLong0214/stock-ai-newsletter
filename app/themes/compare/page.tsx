import { Suspense } from 'react'
import type { Metadata } from 'next'
import { siteConfig } from '@/lib/constants/seo/config'
import ComparisonScreen from './_components/comparison-screen'

export const metadata: Metadata = {
  title: '테마 비교 | 종합점수와 공통 종목',
  description: '최대 5개 테마의 날짜별 종합점수, 공통 종목과 관심도 전망 검증 현황을 비교합니다.',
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
