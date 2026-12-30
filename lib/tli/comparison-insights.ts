import {
  MAX_COMPARE_THEMES, offsetDate, scorePoints, themeChoices, type ComparisonCatalog, type ComparisonData,
  type ComparisonSeries, type ComparisonTheme, type ScoreFactors,
} from './theme-comparison'

export const FACTOR_LABELS = {
  interest: '검색 관심도', news: '뉴스', volatility: '관심도 변동성', activity: '시장 활동',
} as const
export const FACTOR_KEYS = Object.keys(FACTOR_LABELS) as (keyof ScoreFactors)[]
const componentKeys = {
  interest: 'interest_score', news: 'news_momentum', volatility: 'volatility_score', activity: 'activity_score',
}
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object'
const unit = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1
const decimal = (n: number) => Math.round(n * 10) / 10

/** A contribution is meaningful only with that observation's own weights and matching total. */
export function weightedFactors(components: unknown, rawScore: number | null | undefined): ScoreFactors | undefined {
  if (!object(components) || !object(components.weights)) return
  const points = {} as ScoreFactors
  let weightSum = 0, raw = 0
  for (const key of FACTOR_KEYS) {
    const value = components[componentKeys[key]]
    const weight = components.weights[key]
    if (!unit(value) || !unit(weight)) return
    weightSum += weight
    raw += value * weight
    points[key] = decimal(value * weight * 100)
  }
  if (Math.abs(weightSum - 1) < 1e-6 && Math.round(raw * 100) === rawScore) return points
}

export function resolveSelection(catalog: ComparisonCatalog, requested: string[]) {
  const byId = new Map(catalog.themes.map(t => [t.id, t]))
  const themes = [...new Set(requested)].map(id => byId.get(id))
    .filter((t): t is ComparisonTheme => Boolean(t)).slice(0, MAX_COMPARE_THEMES)
  const excluded = requested.length - themes.length
  // A broken shared link must never silently show an unrelated result.
  if (excluded || themes.length > 1) return { themes, excluded }
  const base = themes[0] ?? catalog.themes.find(t => t.name === '2차전지' && t.symbols.length)
    ?? catalog.themes.find(t => t.symbols.length)
  if (!base) return { themes, excluded }
  const best = themeChoices(catalog, base, '', true).sort((a, b) =>
    b.shared - a.shared || b.theme.symbols.length - a.theme.symbols.length)[0]
  return { themes: best ? [base, best.theme] : [base], excluded }
}

/** Only shorten a subtheme when its parent is also visible and the short label is unique. */
export function displayNames(themes: ComparisonTheme[]) {
  const names = themes.map(t => t.name)
  const brief = names.map(name => {
    const parts = name.match(/^([^()]+)\(([^()]+)\)$/)
    if (!parts || !names.includes(parts[1].trim())) return name
    const label = parts[2].replaceAll('/', '·').trim()
    return label && !names.includes(label) ? label : name
  })
  return brief.map((label, i) => brief.indexOf(label) === brief.lastIndexOf(label) ? label : names[i])
}

function particle(name: string, withFinal: string, withoutFinal: string) {
  const last = (name.replace(/\(.+\)$/, '').trim() || name).slice(-1)
  const final = /[가-힣]/.test(last) ? (last.charCodeAt(0) - 44032) % 28 : /[013678LMNR]/i.test(last)
  return name + (final ? withFinal : withoutFinal)
}
const subject = (name: string) => particle(name, '이', '가')

export type Period = 7 | 14 | 30
export const PERIOD_LABELS = { 7: '일주일', 14: '2주', 30: '30일' }
type Ranked = {
  index: number
  name: string
  series: ComparisonSeries
  delta: number | null
}
function leadChange(rows: Ranked[], span: Period) {
  if (rows.some(r => r.delta == null)) return null
  const then = PERIOD_LABELS[span] + ' 전엔'
  const since = PERIOD_LABELS[span] + ' 새'
  const [first, next] = rows
  const gap = first.series.score! - next.series.score!
  const diff = first.delta! - next.delta!
  const before = gap - diff
  if (rows.every(r => r.delta === first.delta)) {
    if (!first.delta) return null
    return `${since} ${rows.length === 2 ? '나란히' : '모두'} ${Math.abs(first.delta)}점${first.delta > 0 ? ' 올랐어요' : ' 내렸어요'}.`
  }
  if (rows.length > 2) {
    const byDelta = [...rows].sort((a, b) => b.delta! - a.delta!)
    const up = byDelta[0], down = byDelta.at(-1)!
    if (up.delta! > 0 && up.delta !== byDelta[1].delta) {
      return `${since} ${subject(up.name)} 가장 많이 올랐어요.`
    }
    if (down.delta! < 0 && down.delta !== byDelta.at(-2)!.delta) {
      return `${since} ${subject(down.name)} 가장 많이 내렸어요.`
    }
    return null
  }
  if (before === 0) return `${then} 동점이었어요.`
  if (!gap) return `${then} ${subject(before < 0 ? next.name : first.name)} ${Math.abs(before)}점 앞섰어요.`
  if (before < 0) return `${since} ${particle(next.name, '을', '를')} 추월했어요.`
  if (diff < 0) return `${since} ${subject(next.name)} 격차를 ${-diff}점 좁혔어요.`
  return `${since} 격차가 ${diff}점 더 벌어졌어요.`
}

function driver(rows: Ranked[]) {
  const [first, second] = rows.map(r => r.series)
  if (rows.length !== 2 || first.score === second.score || !first.factors || !second.factors) return null
  const adjustmentGap = (first.adjustment ?? 0) - (second.adjustment ?? 0)
  // 보정으로 역전한 경우 당일 항목을 선두의 근거로 지목하지 않는다.
  if (first.score! - second.score! <= adjustmentGap) return null
  const { factors: a } = first, { factors: b } = second
  const gaps = FACTOR_KEYS.map(key => ({ key, points: decimal(a[key] - b[key]) })).sort((x, y) => y.points - x.points)
  const top = gaps[0]
  if (top.points < 1 || top.points === gaps[1].points || top.points <= adjustmentGap) return null
  return `${rows[0].name}의 ${FACTOR_LABELS[top.key]} 점수가 ${top.points}점 더 높아요.`
}

export function compareScores(themes: ComparisonTheme[], data: ComparisonData, span: Period) {
  const names = displayNames(themes)
  const date = data.themes[0]?.asOf
  const missing = data.themes.some(t => !t.asOf || t.score == null)
  const sameDate = date && data.themes.every(t => t.asOf === date)
  const fresh = sameDate && date >= offsetDate(data.through, -2) && date <= data.through
  const asOf = !missing && fresh ? date : null
  const baseline = asOf ? offsetDate(asOf, -span) : null
  const rows: Ranked[] = data.themes.map((series, index) => {
    const previous = scorePoints(series).find(p => p.date === baseline)?.score
    return { index, name: names[index], series, delta: previous == null ? null : series.score! - previous }
  })
  if (!asOf) {
    const headline = missing ? '일부 테마의 점수가 없어요'
      : !sameDate ? '테마마다 마지막 집계일이 달라요' : '최근 점수가 아직 없어요'
    return { headline, change: null, driver: null, asOf, rows }
  }
  rows.sort((a, b) => b.series.score! - a.series.score!)
  const [first, second] = rows
  const gap = first.series.score! - second.series.score!
  const winners = rows.filter(r => r.series.score === first.series.score)
  let headline: string
  if (winners.length === rows.length) headline = rows.length === 2 ? '두 테마가 동점이에요' : '모두 동점이에요'
  else if (winners.length > 1) headline = `${winners.map(r => r.name).join(', ')} 공동 1위예요`
  else headline = `${subject(first.name)} ${rows.length > 2 ? '2위보다 ' : ''}${gap}점 앞서요`
  return { headline, change: leadChange(rows, span), driver: driver(rows), asOf, rows }
}

type Member = { indexes: number[] }

export function describeComposition(themes: ComparisonTheme[], members: Member[]) {
  const names = displayNames(themes)
  const missing = themes.findIndex(t => !t.symbols.length)
  const shared = members.filter(m => m.indexes.length >= 2).length
  const common = members.filter(m => m.indexes.length === themes.length).length
  const only = themes.map((_, i) => members.filter(m => m.indexes.length === 1 && m.indexes[0] === i).length)
  const result = { shared, common, only, names, incomplete: missing >= 0 }
  if (missing >= 0) return {
    ...result, headline: '종목 구성을 확인할 수 없어요',
    detail: `${names[missing]}의 구성 종목이 등록되지 않았어요.`,
  }
  if (!shared) return { ...result, headline: '겹치는 종목이 없어요', detail: null }
  if (common === members.length) return { ...result, headline: `${common}종목이 모두 같아요`, detail: null }
  if (themes.length === 2) {
    if (!only[0] || !only[1]) {
      const parent = only[0] ? 0 : 1
      return {
        ...result, headline: `${names[1 - parent]} ${common}종목이 모두 ${names[parent]}에 있어요`,
        detail: `${names[parent]}에만 ${only[parent]}종목이 더 있어요.`,
      }
    }
    return {
      ...result, headline: `전체 ${members.length}종목 중 ${common}종목이 겹쳐요`,
      detail: `${names[0]}에만 ${only[0]}종목, ${names[1]}에만 ${only[1]}종목이 있어요.`,
    }
  }
  const pairs = themes.flatMap((_, i) => themes.slice(i + 1).map((_, k) => {
    const j = i + k + 1
    return { i, j, count: members.filter(m => m.indexes.includes(i) && m.indexes.includes(j)).length }
  })).sort((a, b) => b.count - a.count)
  const top = pairs[0]
  const detail = top.count > pairs[1].count
    ? `${names[top.i]} · ${names[top.j]} 두 테마가 ${top.count}종목으로 가장 많이 겹쳐요.`
    : shared > common ? `두 곳 이상에 속한 종목은 ${shared}개예요.` : null
  return {
    ...result,
    headline: common ? `${common}종목이 ${themes.length}개 테마에 모두 있어요` : '모든 테마에 공통인 종목은 없어요',
    detail,
  }
}
