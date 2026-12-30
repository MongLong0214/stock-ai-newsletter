import { siteConfig, schemaIds } from '@/lib/constants/seo/config'
import { loadMethodologyMetricsSummary } from '@/lib/tli/methodology-metrics'
import MethodologyContent from './_components/methodology-content'

const articleSchema = {
  '@context': 'https://schema.org',
  '@type': 'Article',
  '@id': schemaIds.articleId('/themes/methodology'),
  headline: '테마 추적 알고리즘 — 점수 산출 과정 공개',
  description:
    '테마 점수 산출 방법, 공통 종목 비교와 관심도 전망 검증 기준을 공개합니다.',
  author: {
    '@type': 'Organization',
    '@id': schemaIds.organization,
    name: siteConfig.serviceName,
    url: siteConfig.domain,
  },
  publisher: {
    '@type': 'Organization',
    '@id': schemaIds.organization,
    name: siteConfig.serviceName,
    logo: { '@type': 'ImageObject', url: `${siteConfig.domain}/icon-512.png` },
  },
  mainEntityOfPage: { '@type': 'WebPage', '@id': schemaIds.pageId('/themes/methodology') },
  isPartOf: { '@id': schemaIds.website },
  inLanguage: 'ko-KR',
}

const MethodologyPage = async () => {
  const modelPerformance = await loadMethodologyMetricsSummary()

  return (
    <>
      <script
        id="methodology-article-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(articleSchema).replace(/</g, '\\u003c'),
        }}
      />
      <MethodologyContent modelPerformance={modelPerformance} />
    </>
  )
}

export default MethodologyPage
export const dynamic = 'force-dynamic'
