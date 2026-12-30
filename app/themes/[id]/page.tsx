import './attention.css'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { siteConfig, schemaIds, ensureKSTTimezone, withOgImageVersion } from '@/lib/constants/seo/config'
import { NAVER_DATALAB_DATASET_SCHEMA } from '@/lib/constants/seo/schema'
import { SCORE_COMPONENTS } from '@/lib/tli/constants/score-config'
import { getServerSupabaseClient } from '@/lib/supabase/server-client'
import { formatKSTDateFromTimestamp } from '@/lib/tli/date-utils'
import { STAGE_CONFIG } from '@/lib/tli/types'
import DetailContent from './_components/detail-content'
import ThemeDetailAnalytics from './_components/theme-detail-analytics'
import { themeKeywordVariants } from './theme-keyword-variants'
import { buildThemeMetadataTitle } from './theme-metadata-title'
import { getThemeSeoData } from './theme-seo-data'
import { getThemeDetailServer } from './_services/get-theme-detail-server'

/** 1시간마다 재검증 (ISR) */
export const revalidate = 3600

/** 빌드 시 모든 활성 테마 ID 생성 (SSG) */
export async function generateStaticParams() {
  try {
    const supabase = getServerSupabaseClient()
    const { data } = await supabase
      .from('themes')
      .select('id')
      .eq('is_active', true)

    return (data || []).map((theme) => ({ id: theme.id }))
  } catch {
    return []
  }
}

/** 동적 메타데이터 생성 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const theme = await getThemeSeoData(id)

  if (!theme) {
    return {
      title: '존재하지 않는 테마',
      description: '요청하신 테마 정보를 찾을 수 없습니다. 삭제되었거나 비활성화된 테마일 수 있습니다.',
      robots: { index: false, follow: true },
    }
  }

  const stageKo = theme.stage && theme.stage in STAGE_CONFIG
    ? STAGE_CONFIG[theme.stage as keyof typeof STAGE_CONFIG].label
    : null
  const stocksText = theme.topStocks.length > 0 ? theme.topStocks.slice(0, 3).join(', ') : null
  const asOfDate = formatKSTDateFromTimestamp(theme.updatedAt)

  // WHY: 검색 수요가 있는 탄소배출권·비대면진료 같은 한정어가 잘리지 않도록
  // titleTemplate 포함 접미부를 38자에서 27자로 줄였다. 최장 32자 이름도 총 59자다.
  const title = buildThemeMetadataTitle(theme.name, stageKo, theme.score)

  const descParts = [`${theme.name} 테마 생명주기 분석.`]
  if (stageKo && theme.score != null) {
    descParts.push(`현재 ${stageKo} 단계, 점수 ${theme.score}점${asOfDate ? ` (${asOfDate} 기준)` : ''}.`)
  }
  if (stocksText) descParts.push(`주요 종목: ${stocksText}.`)
  descParts.push('단계별 추이, 생명주기 차트, 관련 종목을 확인하세요.')
  const description = theme.description || descParts.join(' ')

  const keywords = [...new Set([
    `${theme.name} 관련주`,
    `${theme.name} 테마주`,
    `${theme.name} 테마`,
    theme.name,
    ...(theme.name_en ? [`${theme.name_en} stocks`] : []),
    '테마 분석',
    '테마 생명주기',
    '테마주 분석',
    ...theme.topStocks.slice(0, 3),
    ...themeKeywordVariants(theme.name),
  ])]

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical: `${siteConfig.domain}/themes/${id}`,
    },
    openGraph: {
      title: `${title} | StockMatrix`,
      description,
      url: `${siteConfig.domain}/themes/${id}`,
      type: 'article',
      locale: 'ko_KR',
      siteName: siteConfig.serviceName,
      images: [
        {
          url: withOgImageVersion(`${siteConfig.domain}/themes/${id}/opengraph-image`),
          width: 1200,
          height: 630,
          alt: `${theme.name} 테마 생명주기 분석`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | StockMatrix`,
      description,
      images: [withOgImageVersion(`${siteConfig.domain}/themes/${id}/opengraph-image`)],
    },
  }
}

/** 테마 상세 페이지 */
export default async function ThemeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [theme, initialData] = await Promise.all([
    getThemeSeoData(id),
    getThemeDetailServer(id),
  ])

  // 없는 테마는 **404로 끝낸다.**
  //
  // 예전에는 200 + noindex로 본문 껍데기를 렌더했다(soft-404). 검색엔진은 그것을
  // "존재하는 페이지"로 취급해 크롤 예산을 계속 쓰고, 사이트맵의 색인 신호와 정면으로
  // 충돌한다. 조회 실패는 getThemeSeoData가 throw하므로 여기 null은 진짜 부재다 —
  // 일시적 DB 장애가 하드 404로 새어 나가지 않는다.
  if (!theme) notFound()

  const stageKo = theme.stage && theme.stage in STAGE_CONFIG
    ? STAGE_CONFIG[theme.stage as keyof typeof STAGE_CONFIG].label
    : null
  const weightSummary = SCORE_COMPONENTS.map((component) => `${component.label} ${component.weightLabel}`).join(' + ')

  const headline = stageKo && theme.score != null
    ? `${theme.name} 관련주 — ${stageKo} 단계 · 점수 ${theme.score}/100`
    : `${theme.name} 테마 분석`

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': schemaIds.articleId(`/themes/${id}`),
    headline,
    description: theme.description || `${theme.name} 테마의 AI 생명주기 분석`,
    dateModified: ensureKSTTimezone(theme.updatedAt) || new Date().toISOString(),
    datePublished: ensureKSTTimezone(theme.updatedAt) || new Date().toISOString(),
    author: { '@type': 'Organization', '@id': schemaIds.organization, name: siteConfig.serviceName, url: siteConfig.domain },
    publisher: {
      '@type': 'Organization',
      '@id': schemaIds.organization,
      name: siteConfig.serviceName,
      logo: { '@type': 'ImageObject', url: `${siteConfig.domain}/icon-512.png` },
    },
    image: [
      { '@type': 'ImageObject', url: withOgImageVersion(`${siteConfig.domain}/themes/${id}/opengraph-image`), width: 1200, height: 675 },
      { '@type': 'ImageObject', url: withOgImageVersion(`${siteConfig.domain}/themes/${id}/opengraph-image`), width: 1200, height: 900 },
      { '@type': 'ImageObject', url: withOgImageVersion(`${siteConfig.domain}/themes/${id}/opengraph-image`), width: 1200, height: 1200 },
    ],
    mainEntityOfPage: { '@type': 'WebPage', '@id': schemaIds.pageId(`/themes/${id}`) },
    isPartOf: { '@id': schemaIds.website },
    inLanguage: 'ko-KR',
    ...(theme.keywords?.length ? { keywords: theme.keywords.join(', ') } : {}),
    about: {
      '@type': 'Thing',
      name: `${theme.name} 테마`,
      description: `한국 주식시장 ${theme.name} 관련 테마`,
      // 라벨-값 그리드 — 화면에 보이는 수치와 같은 값만 넣는다.
      additionalProperty: [
        ...(theme.score != null ? [{ '@type': 'PropertyValue', name: '생명주기 점수', value: theme.score, maxValue: 100, minValue: 0 }] : []),
        ...(stageKo ? [{ '@type': 'PropertyValue', name: '생명주기 단계', value: stageKo }] : []),
        ...(theme.topStocks.length ? [{ '@type': 'PropertyValue', name: '주요 관련주', value: theme.topStocks.slice(0, 3).join(', ') }] : []),
        { '@type': 'PropertyValue', name: '점수 가중치', value: weightSummary },
      ],
    },
    // 어떤 공개 데이터에서 파생됐는지 밝힌다 — 인용 신뢰의 근거.
    isBasedOn: [
      NAVER_DATALAB_DATASET_SCHEMA,
      { '@type': 'CreativeWork', name: '네이버 뉴스 검색', url: 'https://openapi.naver.com/' },
    ],
    citation: `${siteConfig.domain}/themes/methodology`,
    speakable: {
      '@type': 'SpeakableSpecification',
      xPath: ['/html/head/title', '/html/head/meta[@name=\'description\']/@content'],
    },
    isAccessibleForFree: true,
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: siteConfig.domain },
      { '@type': 'ListItem', position: 2, name: '테마 분석', item: `${siteConfig.domain}/themes` },
      { '@type': 'ListItem', position: 3, name: `${theme.name} 관련주` },
    ],
  }

  return (
    <>
      <ThemeDetailAnalytics
        themeId={id}
        themeName={theme.name}
        themeStage={theme.stage}
        themeScore={theme.score}
      />
      <script
        id="theme-article-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema).replace(/</g, '\\u003c') }}
      />
      <script
        id="theme-breadcrumb-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema).replace(/</g, '\\u003c') }}
      />
      <DetailContent id={id} initialData={initialData} />
    </>
  )
}
