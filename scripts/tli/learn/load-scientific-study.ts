/** Read-only replay of a *single* pre-outcome study. Never creates an experiment cycle. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { fetchAllRows } from '@/lib/supabase/paginate'
import type { StudyOrigin } from '@/lib/tli/eval/types'
import type { ConfirmatoryFeatureInput } from '@/lib/tli/features/build-confirmatory-features'
import { loadFrozenConfirmatoryInputs } from '@/scripts/tli/features/load-confirmatory-feature-inputs'
import { createSupabaseConfirmatoryFeatureBatchDataSource } from '@/scripts/tli/features/supabase-confirmatory-feature-source'
import { ORIGIN_ELIGIBILITY_RULE_VERSION } from '@/scripts/tli/origins/origin-eligibility'
import { supabaseAdmin } from '@/scripts/tli/shared/supabase-admin'
import { isTransientNetworkError, withRetry } from '@/scripts/tli/shared/utils'
import { z } from 'zod'
import { loadConfirmatoryDataset, type LoadedDataset } from './dataset-manifest'
import { computeStudyOriginScheduleSha256 } from './offline-eval-study-lock'
import { parseScientificM1StudyInput } from './scientific-m1-input'

export const REPLAY_KEYWORD_EPOCH = 1
const STUDY_ID = '8c7144f8-f685-4838-8bdc-251f1716e602'

function committedStudy() {
  const bytes = readFileSync('docs/evidence/tli-v3-scientific-rebuild/studies/' + STUDY_ID + '/study-contract.json')
  const contract = z.object({
    id: z.literal(STUDY_ID), first_origin_date: z.iso.date(),
    feature_contract_version: z.literal('tli-attention-v2-f1'), feature_contract_sha256: z.string(),
    labeler_version: z.literal('gta-v2'), label_contract_sha256: z.string(),
  }).parse(JSON.parse(bytes.toString('utf8')))
  return { ...contract, sha256: createHash('sha256').update(bytes).digest('hex') }
}

const historySchema = z.array(z.object({
  study_origin_manifest_id: z.string().uuid(),
  verdict: z.enum(['eligible', 'ineligible']),
  matured: z.boolean(),
  evaluated_at: z.iso.datetime({ offset: true }),
  forecast_origin_manifest_id: z.string().uuid(),
  forecast: z.object({ origin_date: z.iso.date(), forecast_cutoff: z.iso.datetime({ offset: true }) }),
}))

export type ReplayOrigin = StudyOrigin & {
  readonly studyId: string
  readonly forecastId: string
  readonly decisions: { evaluatedAt: string; eligible: boolean }[]
}

async function eligibleSchedule(cutoff: string) {
  const ledger = await fetchAllRows((from, to) => supabaseAdmin
    .from('tli_study_origin_eligibility')
    .select('study_origin_manifest_id,verdict,matured,evaluated_at,binding:tli_study_origin_manifests!inner(study_contract_id),forecast_origin_manifest_id,forecast:tli_forecast_origin_manifests!inner(origin_date,forecast_cutoff)')
    .eq('binding.study_contract_id', STUDY_ID)
    .eq('rule_version', ORIGIN_ELIGIBILITY_RULE_VERSION)
    .lte('evaluated_at', cutoff)
    .order('study_origin_manifest_id').order('evaluated_at').order('id').range(from, to))
  const byId = new Map<string, ReplayOrigin>()
  for (const row of historySchema.parse(ledger)) {
    const studyId = row.study_origin_manifest_id
    const origin: ReplayOrigin = byId.get(studyId) ?? {
      studyId, forecastId: row.forecast_origin_manifest_id, originDate: row.forecast.origin_date,
      forecastCutoff: new Date(row.forecast.forecast_cutoff).toISOString(), decisions: [],
    }
    origin.decisions.push({ evaluatedAt: row.evaluated_at, eligible: row.matured && row.verdict === 'eligible' })
    byId.set(studyId, origin)
  }
  return [...byId.values()].filter(o => o.decisions.at(-1)?.eligible)
    .sort((a, b) => a.originDate.localeCompare(b.originDate))
}

type Batch = Awaited<ReturnType<typeof loadFrozenConfirmatoryInputs>>
export type ReplaySource = {
  readonly readDataset: () => Promise<LoadedDataset>
  readonly readSchedule: () => Promise<ReplayOrigin[]>
  readonly readBatch: (studyOriginManifestId: string) => Promise<Batch>
}

export function createReplaySource(asOfCutoff: string): ReplaySource {
  const source = createSupabaseConfirmatoryFeatureBatchDataSource(supabaseAdmin, { idChunkSize: 125, keywordEpoch: REPLAY_KEYWORD_EPOCH })
  return {
    readDataset: () => loadConfirmatoryDataset({ studyContractId: STUDY_ID, asOfCutoff }),
    readSchedule: () => eligibleSchedule(asOfCutoff),
    async readBatch(studyOriginManifestId) {
      const batch = await loadFrozenConfirmatoryInputs({ studyOriginManifestId }, source)
      console.info('주간 입력 확인', batch.originDate, batch.inputs.length + '건')
      return batch
    },
  }
}

export function retryRead<T>(fn: () => Promise<T>, context: string) {
  return withRetry(async () => {
    try {
      return await fn()
    } catch (error) {
      // PostgREST often throws a plain object. Never put its details, URLs or row data in the log.
      const rawCode = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      const code = typeof rawCode === 'string' && /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(rawCode) ? rawCode : null
      const transient = isTransientNetworkError(error) || code === '57014' || code === 'PGRST003'
        || (code !== null && /^(?:08...|53...|57P0[123])$/.test(code))
      if (!transient && error instanceof Error && !code) throw error
      const reason = code ?? (transient ? 'network timeout' : 'unexpected database response')
      throw Object.assign(new Error(context + ' · ' + reason), { retryableRead: transient })
    }
  }, 3, context, { shouldRetry: e => e instanceof Error && 'retryableRead' in e && e.retryableRead === true })
}

// A name-based replay seed, independent of outcomes, distinct from any registered cycle.
function replayId(studyId: string, scheduleSha256: string) {
  const uuid = createHash('sha1').update(Buffer.from(studyId.replaceAll('-', ''), 'hex'))
    .update('research-replay-v1/' + scheduleSha256).digest().subarray(0, 16)
  uuid[6] = (uuid[6] & 15) | 80
  uuid[8] = (uuid[8] & 63) | 128
  return uuid.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, '$1-$2-$3-$4-$5')
}

export async function loadScientificReplay(asOfCutoff: string) {
  const contract = committedStudy()
  const reader = createReplaySource(asOfCutoff)
  return assembleScientificReplay(reader, contract, asOfCutoff)
}

export async function assembleScientificReplay(
  source: ReplaySource, lock: Pick<ReturnType<typeof committedStudy>,
    'first_origin_date' | 'feature_contract_sha256' | 'label_contract_sha256' | 'sha256'> & { id: string },
  asOfCutoff: string,
) {
  const readFreeze = () => retryRead(() => Promise.all([source.readDataset(), source.readSchedule()]), 'weekly study')
  const [dataset, schedule] = await readFreeze()
  const manifest = dataset.manifest
  if (manifest.study_contract_id !== lock.id || manifest.study_contract_sha256 !== lock.sha256
    || manifest.feature_contract_sha256 !== lock.feature_contract_sha256
    || manifest.label_contract_sha256 !== lock.label_contract_sha256
    || manifest.as_of_cutoff !== asOfCutoff) throw new Error('weekly replay contract mismatch')

  const rowsByOrigin = new Map<string, LoadedDataset['rows'][number][]>()
  for (const row of dataset.rows) {
    const list = rowsByOrigin.get(row.studyOriginManifestId) ?? []
    list.push(row)
    rowsByOrigin.set(row.studyOriginManifestId, list)
  }
  if (rowsByOrigin.size !== schedule.length || !schedule.length) throw new Error('weekly replay missing origins')
  const origins = schedule.map(({ originDate, forecastCutoff, studyId, forecastId, decisions }, i) => {
    const rows = rowsByOrigin.get(studyId)
    if (!rows?.length || !decisions.at(-1)?.eligible || decisions.some(d => !(Date.parse(d.evaluatedAt) <= Date.parse(asOfCutoff)))
      || originDate < lock.first_origin_date || (i > 0 && originDate <= schedule[i - 1].originDate)
      || forecastCutoff !== originDate + 'T09:00:00.000Z' || forecastCutoff > asOfCutoff
      || rows.some(r => r.baseDate !== originDate || r.forecastOriginManifestId !== forecastId)) {
      throw new Error('weekly replay origin mismatch at ' + originDate)
    }
    return { originDate, forecastCutoff }
  })
  const identity = { studyContractId: lock.id, studyContractSha256: lock.sha256 }
  const studyOriginScheduleSha256 = computeStudyOriginScheduleSha256({ ...identity, studyOriginSchedule: origins })
  const featureInputs: ConfirmatoryFeatureInput[] = []
  // One bounded batch per origin. Frozen children without a final GT-A outcome are not training rows.
  for (const o of schedule) {
    const batch = await retryRead(() => source.readBatch(o.studyId), 'weekly inputs ' + o.originDate)
    if (batch.studyOriginManifestId !== o.studyId || batch.forecastOriginManifestId !== o.forecastId
      || batch.originDate !== o.originDate || batch.forecastCutoff !== o.forecastCutoff
      || batch.studyContractId !== lock.id || batch.studyContractSha256 !== lock.sha256
      || batch.featureContractSha256 !== lock.feature_contract_sha256) {
      throw new Error('weekly replay manifest mismatch at ' + o.originDate)
    }
    const byTheme = new Map(batch.inputs.map(input => [input.themeId, input]))
    if (byTheme.size !== batch.inputs.length) throw new Error('duplicate frozen theme')
    for (const row of rowsByOrigin.get(o.studyId)!) {
      const f = byTheme.get(row.themeId)
      if (!f || f.studyContractId !== lock.id || f.studyContractSha256 !== lock.sha256
        || f.studyOriginManifestId !== o.studyId || f.forecastOriginManifestId !== o.forecastId
        || f.studyOriginManifestSha256 !== batch.studyOriginManifestSha256
        || f.forecastOriginManifestSha256 !== batch.forecastOriginManifestSha256
        || f.featureContractSha256 !== lock.feature_contract_sha256 || f.baseDate !== o.originDate
        || f.cutoffAt !== o.forecastCutoff) throw new Error('weekly replay input mismatch at ' + o.originDate)
      featureInputs.push(f)
    }
  }
  const [after, afterSchedule] = await readFreeze()
  if (after.manifestSha256 !== dataset.manifestSha256 || JSON.stringify(afterSchedule) !== JSON.stringify(schedule)) {
    throw new Error('weekly replay changed during assembly')
  }
  const study = parseScientificM1StudyInput({
    cycleId: replayId(lock.id, studyOriginScheduleSha256), dataset, origins, featureInputs,
  })
  return { study, schedule, researchLock: { ...identity, studyOriginScheduleSha256 } }
}

export type ScientificReplay = Awaited<ReturnType<typeof loadScientificReplay>>
