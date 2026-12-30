import Link from 'next/link'
import { ArrowLeft, GitCompareArrows } from 'lucide-react'
import type { ThemeDetail } from '@/lib/tli/types'
import ThemePrediction from '../theme-prediction'

export default function DetailHeader({ theme }: { theme: ThemeDetail }) {
  return (
    <header>
      <nav className="ta-nav" aria-label="테마 메뉴">
        <Link href="/themes"><ArrowLeft size={17} aria-hidden />테마 목록</Link>
        <Link href={'/themes/compare?ids=' + theme.id} prefetch={false}>
          <GitCompareArrows size={17} aria-hidden />테마 비교
        </Link>
      </nav>
      <h1>{theme.name}</h1>
      <ThemePrediction themeId={theme.id} attention={theme.attention} timeline={theme.interestTimeline} />
    </header>
  )
}
