/** 현재 구성 종목과 관측 점수만 다룬다. 과거 사례나 예측 점수를 섞지 않는다. */
export const MAX_COMPARE_THEMES = 5
export type ComparisonTheme = { id: string; name: string; nameEn: string | null; symbols: string[] }
export type ComparisonCatalog = { themes: ComparisonTheme[]; stocks: Record<string, string> }
export type StockMembership = { theme_id: string; symbol: string; name: string }
export type ScorePoint = { date: string; score: number }
export type ScoreFactors = Record<'interest' | 'news' | 'volatility' | 'activity', number>
export type ComparisonSeries = {
  factors?: ScoreFactors
  adjustment?: number
  id: string
  score: number | null
  stage: string | null
  isReigniting: boolean
  asOf: string | null
  history: ScorePoint[]
  prior?: ScorePoint[]
}
export type ComparisonData = { themes: ComparisonSeries[]; through: string; warnings: string[] }

export function buildCatalog(
  themes: { id: string; name: string; name_en: string | null }[],
  rows: StockMembership[],
): ComparisonCatalog {
  const memberships = new Map(themes.map(t => [t.id, new Set<string>()]))
  const stocks: Record<string, string> = Object.create(null)
  for (const { theme_id, symbol, name } of rows) {
    const set = memberships.get(theme_id)
    if (!set || !symbol) continue
    set.add(symbol)
    stocks[symbol] = name
  }
  return {
    themes: themes.map(t => ({
      id: t.id, name: t.name, nameEn: t.name_en, symbols: [...(memberships.get(t.id) ?? [])].sort(),
    })),
    stocks,
  }
}

export function stockMemberships(themes: ComparisonTheme[], stocks: ComparisonCatalog['stocks']) {
  const bySymbol = new Map<string, number[]>()
  themes.forEach((theme, index) => {
    for (const symbol of new Set(theme.symbols)) {
      const indexes = bySymbol.get(symbol) ?? []
      indexes.push(index)
      bySymbol.set(symbol, indexes)
    }
  })
  return [...bySymbol].map(([symbol, indexes]) => ({ symbol, name: stocks[symbol] ?? symbol, indexes }))
    .sort((a, b) => b.indexes.length - a.indexes.length || a.name.localeCompare(b.name, 'ko') || a.symbol.localeCompare(b.symbol))
}

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, '')

export function themeChoices(catalog: ComparisonCatalog, base: ComparisonTheme | undefined, query: string, sharedOnly: boolean) {
  const term = normalize(query)
  const symbols = new Set(base?.symbols)
  return catalog.themes
    .filter(t => !term || normalize(t.name).includes(term) || normalize(t.nameEn ?? '').includes(term)
      || t.symbols.some(s => normalize(s).includes(term) || normalize(catalog.stocks[s] ?? '').includes(term)))
    .map(theme => ({
      theme,
      shared: theme.id === base?.id ? 0 : theme.symbols.filter(s => symbols.has(s)).length,
    }))
    .filter(({ shared }) => !base || !sharedOnly || shared > 0)
    .sort((a, b) => b.shared - a.shared || a.theme.name.localeCompare(b.theme.name, 'ko'))
}

/** KST 날짜 문자열을 달력상의 일자로 계산. 날짜가 다른 두 점은 절대 같은 관측으로 보지 않는다. */
export function offsetDate(iso: string, days: number) {
  const date = new Date(iso + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function scorePoints(series: ComparisonSeries) {
  return [...(series.prior ?? []), ...series.history]
}

export function alignScores(series: ComparisonSeries[], through: string, span: number) {
  const maps = series.map(s => new Map(scorePoints(s).map(p => [p.date, p.score])))
  return Array.from({ length: span }, (_, i) => {
    const date = offsetDate(through, i - span + 1)
    return { date, values: maps.map(m => m.get(date) ?? null) }
  })
}
