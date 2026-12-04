import { MetadataRoute } from 'next';
import { getServerSupabaseClient } from '@/lib/supabase/server-client';
import { fetchAllRows } from '@/lib/supabase/paginate';
import { siteConfig } from '@/lib/constants/seo/config';
import { getKSTDateString } from '@/lib/tli/date-utils';
import { isValidBlogSlug } from './blog/_utils/slug-validator';
import { isOwnBlogImageUrl } from './blog/_utils/markdown-visuals';

// 테마 상세 페이지의 ISR(3600)과 주기를 맞춘다.
//
// 24시간이었을 때, 비활성화된 테마가 최대 하루 동안 사이트맵에 남았다. 그 사이 사이트맵은
// "색인하라", 페이지는 noindex로 "하지 마라"를 동시에 내보내 신호가 충돌하고 크롤 예산이
// 샜다. 비활성 필터(is_active)는 원래 있었으므로 문제는 필터가 아니라 **갱신 지연**이다.
export const revalidate = 3600;

// 정적 페이지 실제 편집일 — 콘텐츠를 실제로 고칠 때만 수동 갱신한다.
// 빌드·배포만으로 lastmod를 갱신하지 않는다(lastmod 신뢰도 유지).
const STATIC_PAGE_UPDATED = new Date('2026-03-18');

/** 언어 alternates (단일언어 사이트용 x-default + ko) */
function withAlternates(url: string) {
  return {
    languages: {
      'ko': url,
      'x-default': url,
    },
  };
}

interface PublishedBlogRow {
  slug: string;
  published_at: string;
  updated_at: string | null;
  /** schema_data.image — 파이프라인이 본문 커버를 실은 글에만 있다 */
  cover: string | null;
}

async function getPublishedBlogSlugs(): Promise<PublishedBlogRow[]> {
  try {
    const supabase = getServerSupabaseClient();
    return await fetchAllRows<PublishedBlogRow>((from, to) =>
      supabase
        .from('blog_posts')
        .select('slug, published_at, updated_at, cover:schema_data->>image')
        .eq('status', 'published')
        .order('published_at', { ascending: false })
        .range(from, to),
    );
  } catch (error) {
    console.error('[Sitemap] 발행 블로그 조회 실패', error);
    throw error;
  }
}

async function getTopBlogTags(): Promise<string[]> {
  try {
    const supabase = getServerSupabaseClient();
    const data = await fetchAllRows<{ tags: string[] | null }>((from, to) =>
      supabase
        .from('blog_posts')
        .select('tags')
        .eq('status', 'published')
        .order('published_at', { ascending: false })
        .range(from, to),
    );

    const tagCounts = new Map<string, number>();
    data.forEach((post) => {
      post.tags?.forEach((tag: string) => {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      });
    });

    return [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([tag]) => tag);
  } catch {
    return [];
  }
}


async function getActiveThemeIds(): Promise<{ id: string; updated_at: string | null }[]> {
  try {
    const supabase = getServerSupabaseClient();
    return await fetchAllRows<{ id: string; updated_at: string | null }>((from, to) =>
      supabase
        .from('themes')
        .select('id, updated_at')
        .eq('is_active', true)
        .range(from, to),
    );
  } catch {
    return [];
  }
}

// 테마 페이지 본문(점수·단계·관련주)은 점수 산출과 함께 매일 바뀐다. themes.updated_at은 테마 메타를
// 고칠 때만 바뀌어(240개 중 237개가 몇 달째 같은 날) lastmod로 쓰면 신선도 신호가 틀린다.
const THEME_LASTMOD_WINDOW_DAYS = 14;

/** 테마별 최신 점수 산출 시각. 조회 실패 시 빈 Map → 테마 updated_at으로 폴백(URL은 유지). */
async function getLatestThemeScoreDates(): Promise<Map<string, string>> {
  try {
    const supabase = getServerSupabaseClient();
    const rows = await fetchAllRows<{ theme_id: string; calculated_at: string }>((from, to) =>
      supabase
        .from('lifecycle_scores')
        .select('theme_id, calculated_at')
        .gte('calculated_at', getKSTDateString(-THEME_LASTMOD_WINDOW_DAYS))
        .order('calculated_at', { ascending: false })
        .range(from, to),
    );
    const latest = new Map<string, string>();
    for (const row of rows) {
      const prev = latest.get(row.theme_id);
      if (!prev || row.calculated_at > prev) latest.set(row.theme_id, row.calculated_at);
    }
    return latest;
  } catch (error) {
    console.error('[sitemap] theme score dates load failed:', error instanceof Error ? error.message : String(error));
    return new Map();
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = siteConfig.domain;

  const [blogPosts, topTags, themeIds, themeScoreDates] = await Promise.all([
    getPublishedBlogSlugs(),
    getTopBlogTags(),
    getActiveThemeIds(),
    getLatestThemeScoreDates(),
  ]);

  // 동적 허브(홈·블로그·아카이브·테마 목록)의 lastmod = 발행 블로그의 실제 최신 갱신일.
  // 빌드 시각(new Date())을 쓰면 배포마다 lastmod가 바뀌어 신뢰도가 무너지므로 콘텐츠 실날짜를 쓴다.
  const latestContentDate = blogPosts.length
    ? new Date(Math.max(...blogPosts.map((p) => new Date(p.updated_at || p.published_at).getTime())))
    : STATIC_PAGE_UPDATED;

  const staticPages: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: latestContentDate, changeFrequency: 'daily', priority: 1.0, alternates: withAlternates(baseUrl) },
    { url: `${baseUrl}/about`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'monthly', priority: 0.8, alternates: withAlternates(`${baseUrl}/about`) },
    { url: `${baseUrl}/faq`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'monthly', priority: 0.8, alternates: withAlternates(`${baseUrl}/faq`) },
    { url: `${baseUrl}/technical-indicators`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'monthly', priority: 0.9, alternates: withAlternates(`${baseUrl}/technical-indicators`) },
    { url: `${baseUrl}/subscribe`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'weekly', priority: 0.9, alternates: withAlternates(`${baseUrl}/subscribe`) },
    { url: `${baseUrl}/archive`, lastModified: latestContentDate, changeFrequency: 'daily', priority: 0.9, alternates: withAlternates(`${baseUrl}/archive`) },
    { url: `${baseUrl}/blog`, lastModified: latestContentDate, changeFrequency: 'daily', priority: 0.9, alternates: withAlternates(`${baseUrl}/blog`) },
    { url: `${baseUrl}/themes`, lastModified: latestContentDate, changeFrequency: 'daily', priority: 0.9, alternates: withAlternates(`${baseUrl}/themes`) },
    { url: `${baseUrl}/themes/methodology`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'monthly', priority: 0.8, alternates: withAlternates(`${baseUrl}/themes/methodology`) },
    { url: `${baseUrl}/developers`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'monthly', priority: 0.6, alternates: withAlternates(`${baseUrl}/developers`) },
    { url: `${baseUrl}/privacy`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'yearly', priority: 0.3, alternates: withAlternates(`${baseUrl}/privacy`) },
    { url: `${baseUrl}/terms`, lastModified: STATIC_PAGE_UPDATED, changeFrequency: 'yearly', priority: 0.3, alternates: withAlternates(`${baseUrl}/terms`) },
  ];

  const blogPages: MetadataRoute.Sitemap = blogPosts
    .filter((post) => isValidBlogSlug(post.slug))
    .map((post) => {
      const url = `${baseUrl}/blog/${post.slug}`;
      return {
        url,
        lastModified: new Date(post.updated_at || post.published_at),
        changeFrequency: 'weekly',
        priority: 0.8,
        alternates: withAlternates(url),
        // 사이트맵 이미지는 우리 스토리지 커버만 싣는다
        ...(post.cover && isOwnBlogImageUrl(post.cover) ? { images: [post.cover] } : {}),
      };
    });

  const tagPages: MetadataRoute.Sitemap = topTags.map((tag) => {
    const url = `${baseUrl}/blog/tag/${encodeURIComponent(tag)}`;
    return {
      url,
      lastModified: latestContentDate,
      changeFrequency: 'daily',
      priority: 0.6,
      alternates: withAlternates(url),
    };
  });

  // 테마 상세(/themes/[id]) — 색인 노출한다.
  // 이 페이지들은 이미 index,follow + self-canonical로 서빙되고 generateStaticParams가
  // is_active 테마를 전부 프리렌더한다. sitemap에서만 빼두면 색인은 되면서 발견만 느려지는
  // 어중간한 상태가 되므로 실동작에 맞춰 포함한다.
  // 비활성 테마는 getActiveThemeIds가 제외하고, 그 페이지는 404를 낸다(page.tsx notFound).
  const themePages: MetadataRoute.Sitemap = themeIds.map((theme) => {
    const url = `${baseUrl}/themes/${theme.id}`;
    const contentDate = themeScoreDates.get(theme.id) ?? theme.updated_at;
    return {
      url,
      lastModified: contentDate ? new Date(contentDate) : latestContentDate,
      changeFrequency: 'daily',
      priority: 0.7,
      alternates: withAlternates(url),
    };
  });

  return [...staticPages, ...blogPages, ...tagPages, ...themePages];
}
