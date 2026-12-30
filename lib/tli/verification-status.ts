/** 공개하는 값은 확정된 관측 주 수와 최근 입력 상태뿐이다. 예측치나 정답은 반환하지 않는다. */
export type InputState = 'usable' | 'absent' | 'interest' | 'news' | 'unavailable'
export type VerificationStatus = {
  latestDate: string
  latestEligible: boolean
  matureWeeks: number
  pendingWeeks: number
  themes: Record<string, { completeWeeks: number; input: InputState }>
}

export interface OriginStatus {
  forecast_origin_manifest_id: string
  origin_date: string
  verdict: string
  matured: boolean
}

export interface InputStatus {
  theme_id: string
  input_status: string
  abstain_reason: string | null
}

export interface FinalObservation {
  theme_id: string
  forecast_origin_manifest_id: string
  base_date: string
}

function inputState(row: InputStatus | undefined): InputState {
  if (!row) return 'absent'
  if (row.input_status === 'usable') return 'usable'
  if (row.abstain_reason === 'interest_run_unavailable') return 'interest'
  if (row.abstain_reason === 'news_observations_incomplete') return 'news'
  return 'unavailable'
}

export function summarizeVerification(
  activeIds: string[],
  origins: OriginStatus[],
  latestInputs: InputStatus[],
  observations: FinalObservation[],
): VerificationStatus | null {
  const latest = [...origins].sort((a, b) => b.origin_date.localeCompare(a.origin_date))[0]
  if (!latest) return null
  if (new Set(origins.map(o => o.origin_date)).size !== origins.length) throw new Error('Duplicate study week')

  const eligible = origins.filter(o => o.verdict === 'eligible')
  const mature = new Map(eligible.filter(o => o.matured).map(o => [o.forecast_origin_manifest_id, o.origin_date]))
  const inputs = new Map(latestInputs.map(row => [row.theme_id, row]))
  const complete = new Map<string, Set<string>>()
  for (const row of observations) {
    if (mature.get(row.forecast_origin_manifest_id) !== row.base_date) continue
    const weeks = complete.get(row.theme_id) ?? new Set<string>()
    weeks.add(row.base_date)
    complete.set(row.theme_id, weeks)
  }
  return {
    latestDate: latest.origin_date,
    latestEligible: latest.verdict === 'eligible',
    matureWeeks: mature.size,
    pendingWeeks: eligible.length - mature.size,
    themes: Object.fromEntries(activeIds.map(id => [id, {
      completeWeeks: complete.get(id)?.size ?? 0,
      input: inputState(inputs.get(id)),
    }])),
  }
}
