import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/supabase/paginate'
import {
  summarizeVerification, type FinalObservation, type InputStatus, type OriginStatus,
} from '@/lib/tli/verification-status'

export async function loadReadiness(client: SupabaseClient) {
  const { data: study, error } = await client.from('tli_attention_study_contracts')
    .select('id').eq('contract_version', 'tli-attention-study-v1').maybeSingle()
  if (error) throw error
  if (!study) return null

  const [bindings, active] = await Promise.all([
    fetchAllRows<{ id: string }>((from, to) => client.from('tli_study_origin_manifests')
      .select('id').eq('study_contract_id', study.id).order('id').range(from, to)),
    fetchAllRows<{ id: string }>((from, to) => client.from('themes')
      .select('id').eq('is_active', true).order('id').range(from, to)),
  ])
  if (!bindings.length) return null

  const origins: OriginStatus[] = []
  for (let i = 0; i < bindings.length; i += 100) {
    const { data, error } = await client.from('tli_study_origin_eligibility_latest')
      .select('forecast_origin_manifest_id, origin_date, verdict, matured')
      .eq('rule_version', 'origin-eligibility-v2')
      .in('study_origin_manifest_id', bindings.slice(i, i + 100).map(b => b.id))
    if (error) throw error
    origins.push(...(data ?? []))
  }
  const latest = origins.sort((a, b) => b.origin_date.localeCompare(a.origin_date))[0]
  if (!latest) return null

  const matureIds = origins.filter(o => o.verdict === 'eligible' && o.matured).map(o => o.forecast_origin_manifest_id)
  const asOf = new Date().toISOString()
  async function loadFinalObservations() {
    const observations: FinalObservation[] = []
    for (let i = 0; i < matureIds.length; i += 100) {
      const rows = await fetchAllRows<FinalObservation>((from, to) => client.from('theme_labels')
        .select('theme_id, forecast_origin_manifest_id, base_date')
        .eq('label_type', 'gt_a').eq('labeler_version', 'gta-v2').eq('horizon_days', 5)
        .eq('label_status', 'final').eq('scientific_use_status', 'confirmatory_eligible')
        .eq('scientific_use_reason', 'gta_v2_exact_contract').eq('rescale_suspect', false)
        .not('y_binary', 'is', null).lte('finalized_at', asOf)
        .in('forecast_origin_manifest_id', matureIds.slice(i, i + 100)).order('id').range(from, to))
      observations.push(...rows)
    }
    return observations
  }
  const [inputs, finals] = await Promise.all([
    fetchAllRows<InputStatus>((from, to) => client.from('tli_forecast_origin_theme_inputs')
      .select('theme_id, input_status, abstain_reason')
      .eq('forecast_origin_manifest_id', latest.forecast_origin_manifest_id).order('theme_id').range(from, to)),
    loadFinalObservations(),
  ])
  return summarizeVerification(active.map(t => t.id), origins, inputs, finals)
}
