import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/supabase/paginate'
import { addKoreanTradingDays, isKoreanTradingDate } from '@/lib/tli/trading-calendar'
import {
  asPercentages, estimateSearch, fitSearch, validateSearchWeeks, type SearchFit, type SearchOutlook,
} from '@/lib/tli/search-outlook'
import {
  closeTime, decodeInput, decodeWeek, observationDays, type DecodedWeek,
  type ExactLabel, type Identity, type InputRun, type Origin,
} from './decode'

const source = 'source,contract_version,status,keyword_group_hash,completed_at'
const inputs = `${source},source_max_date,observations:tli_interest_observations(theme_id,trading_date,keyword_epoch,normalized)`
const labelColumns = [
  'theme_id,base_date,keyword_epoch,y_binary,g_log_ratio,finalized_at,future_dates,past_dates',
  'forecast_origin_manifest_id,forecast_keyword_group_sha256',
  `input:tli_collection_runs!forecast_interest_run_id(${inputs})`,
  `outcome:tli_collection_runs!label_source_run_id(${source})`,
].join(',')

// The 09:00 KST collection takes time. Until the daily handoff, today's
// session is still the first of the previous forecast's five sessions.
export function outlookBaseDate(today: string, now: number) {
  const ready = isKoreanTradingDate(today) && now >= Date.parse(today + 'T10:00:00+09:00')
  return ready ? today : addKoreanTradingDays(today, -1)
}

async function matureOrigins(client: SupabaseClient, baseDate: string, cutoff: number) {
  const { data: study, error } = await client.from('tli_attention_study_contracts')
    .select('id').eq('contract_version', 'tli-attention-study-v1').maybeSingle()
  if (error) throw error
  if (!study) return []
  const bindings = await fetchAllRows<{ id: string }>((from, to) => client.from('tli_study_origin_manifests')
    .select('id').eq('study_contract_id', study.id).order('id').range(from, to))
  const eligible: Origin[] = []
  for (let i = 0; i < bindings.length; i += 100) {
    const { data, error } = await client.from('tli_study_origin_eligibility_latest')
      .select('forecast_origin_manifest_id,origin_date,evaluated_at,usable_theme_count')
      .eq('rule_version', 'origin-eligibility-v2').eq('verdict', 'eligible').eq('matured', true)
      .lt('origin_date', addKoreanTradingDays(baseDate, -5)).lte('evaluated_at', new Date(cutoff).toISOString())
      .in('study_origin_manifest_id', bindings.slice(i, i + 100).map(b => b.id))
    if (error) throw error
    eligible.push(...(data ?? []))
  }
  if (new Set(eligible.map(o => o.origin_date)).size !== eligible.length) throw new Error('Duplicate outlook origins')
  return eligible.sort((a, b) => a.origin_date.localeCompare(b.origin_date)).slice(-26)
}

export async function loadWeek(client: SupabaseClient, origin: Origin) {
  const rows = await fetchAllRows<ExactLabel>((from, to) => client.from('theme_labels')
    .select(labelColumns)
    .eq('forecast_origin_manifest_id', origin.forecast_origin_manifest_id).eq('base_date', origin.origin_date)
    .eq('label_type', 'gt_a').eq('labeler_version', 'gta-v2').eq('horizon_days', 5)
    .eq('label_status', 'final').eq('scientific_use_status', 'confirmatory_eligible')
    .eq('scientific_use_reason', 'gta_v2_exact_contract').eq('rescale_suspect', false)
    .order('theme_id').range(from, to).overrideTypes<ExactLabel[], { merge: false }>())
  return decodeWeek(origin, rows)
}

type Model = {
  fit: SearchFit
  identities: Record<string, Identity>
  weeks: number
}

export function trainOutlook(weeks: DecodedWeek[], cutoff: number): Model | null {
  const known = weeks.filter(w => w.availableAt <= cutoff)
  const last = known[known.length - 1]
  if (!last || !validateSearchWeeks(known).usable) return null
  const fit = fitSearch(known.flatMap(w => w.rows))
  if (!fit) return null
  // Require direct continuity with the latest eligible cohort.
  return { fit, identities: last.identities, weeks: known.length }
}

export async function loadModel(
  client: SupabaseClient, baseDate: string,
  read: (origin: Origin) => Promise<DecodedWeek>, now = Date.now(),
) {
  const cutoff = Math.min(now, closeTime(baseDate))
  const origins = await matureOrigins(client, baseDate, cutoff)
  if (!origins.length || origins[origins.length - 1].origin_date < addKoreanTradingDays(baseDate, -20)) return null
  const weeks: DecodedWeek[] = []
  // Bound simultaneous history reads even on a completely cold deploy.
  for (let i = 0; i < origins.length; i += 4) {
    weeks.push(...await Promise.all(origins.slice(i, i + 4).map(read)))
  }
  return trainOutlook(weeks, cutoff)
}

type Theme = { id: string; keyword_epoch: number }

export function buildBoard(
  model: Model, baseDate: string, active: Theme[], runs: InputRun[], now = Date.now(),
) {
  const byTheme: Record<string, SearchOutlook> = {}
  const days = observationDays(baseDate)
  const startDate = addKoreanTradingDays(baseDate, 1)
  const endDate = addKoreanTradingDays(baseDate, 5)
  const cutoff = Math.min(closeTime(baseDate), now)
  const epochs = new Map(active.map(theme => [theme.id, theme.keyword_epoch]))
  for (const run of runs) {
    const theme = run.observations?.[0]?.theme_id
    const identity = model.identities[theme]
    if (!identity || epochs.get(theme) !== identity.epoch) continue
    const features = decodeInput(run, days, theme, identity, cutoff)
    if (!features) continue
    const result = asPercentages(estimateSearch(model.fit, features))
    if (!result) continue
    byTheme[theme] = {
      method: 'search-trend-v1', baseDate, observedThrough: days[19], startDate, endDate,
      trainingCount: model.fit.rows, trainingWeeks: model.weeks, ...result,
    }
  }
  return byTheme
}

export async function loadBoard(client: SupabaseClient, baseDate: string, model: Model, now = Date.now()) {
  const days = observationDays(baseDate)
  const end = new Date(Math.min(closeTime(baseDate), now)).toISOString()
  const [active, runs] = await Promise.all([
    fetchAllRows<Theme>((from, to) => client.from('themes')
      .select('id,keyword_epoch').eq('is_active', true).order('id').range(from, to)),
    fetchAllRows<InputRun>((from, to) => client.from('tli_collection_runs')
      .select(inputs)
      .eq('source', 'naver_datalab').eq('status', 'complete').eq('contract_version', 'tli-interest-v1')
      .gte('collected_at', days[19] + 'T00:00:00+09:00').lte('collected_at', end).lte('completed_at', end)
      .eq('request_window_start', days[0]).eq('request_window_end', days[19]).eq('observed_row_count', 20)
      .order('collected_at').order('id').range(from, to).overrideTypes<InputRun[], { merge: false }>()),
  ])
  return buildBoard(model, baseDate, active, runs, now)
}
