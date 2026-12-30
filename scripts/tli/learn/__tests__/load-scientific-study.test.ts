import { describe, expect, it, vi } from 'vitest'
import { assembleScientificReplay, retryRead, type ReplaySource } from '../load-scientific-study'
import { buildScientificM1EvaluationPlan } from '../offline-eval-scientific-m1'
import { buildScientificM1Fixture } from './offline-eval-scientific-m1-fixture'

function fixture() {
  const { dataset, origins, featureInputs } = buildScientificM1Fixture()
  const { manifest } = dataset
  const lock = {
    id: manifest.study_contract_id, sha256: manifest.study_contract_sha256,
    first_origin_date: origins[0].originDate,
    feature_contract_sha256: manifest.feature_contract_sha256, label_contract_sha256: manifest.label_contract_sha256,
  }
  const schedule = origins.map(o => {
    const f = featureInputs.find(i => i.baseDate === o.originDate)!
    return {
      ...o, studyId: f.studyOriginManifestId, forecastId: f.forecastOriginManifestId,
      decisions: [{ evaluatedAt: o.forecastCutoff, eligible: true }],
    }
  })
  const source: ReplaySource = {
    readDataset: async () => dataset,
    readSchedule: async () => schedule,
    readBatch: vi.fn(async (id: string) => {
      const inputs = featureInputs.filter(i => i.studyOriginManifestId === id).reverse()
      const f = inputs[0]
      return {
        studyOriginManifestId: id, studyOriginManifestSha256: f.studyOriginManifestSha256,
        studyContractId: f.studyContractId, studyContractSha256: f.studyContractSha256,
        featureContractSha256: f.featureContractSha256, featureContractVersion: f.featureContractVersion,
        forecastOriginManifestId: f.forecastOriginManifestId, forecastOriginManifestSha256: f.forecastOriginManifestSha256,
        originDate: f.baseDate, forecastCutoff: f.cutoffAt,
        inputs: [...inputs, { ...f, themeId: 'non-final' }],
      }
    }),
  }
  const run = (overrides?: Partial<ReplaySource>) => assembleScientificReplay({ ...source, ...overrides }, lock, manifest.as_of_cutoff)
  return { schedule, dataset, run, source, lock }
}

describe('automatic offline study assembly', () => {
  it.each([
    { code: '57014', message: '' }, { code: 'PGRST003' }, { message: 'TypeError: fetch failed' },
    new Error('socket closed', { cause: { code: 'ECONNRESET' } }),
  ])('retries a temporary read and reports only the safe code or category', async error => {
    vi.useFakeTimers()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const read = vi.fn().mockRejectedValueOnce(error).mockRejectedValueOnce(error).mockResolvedValue(42)
      const result = retryRead(read, 'weekly inputs')
      await vi.runAllTimersAsync()
      expect(await result).toBe(42)
      expect(read).toHaveBeenCalledTimes(3)
      expect(log).toHaveBeenCalledTimes(2)
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/object Object|TypeError|socket closed/)
    } finally {
      log.mockRestore()
      vi.useRealTimers()
    }
  })

  it('stops on bad schemas and constraints, without logging response details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const read = vi.fn().mockRejectedValue({ code: '42703', message: 'private data', details: 'raw input' })
      await expect(retryRead(read, 'weekly points')).rejects.toThrow('weekly points · 42703')
      expect(read).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/private data|raw input|object Object/)
    } finally {
      log.mockRestore()
    }
  })

  it('uses one frozen batch per origin and the exact final label set, with deterministic seed and split', async () => {
    const { run, source, dataset } = fixture()
    const a = await run()
    expect(source.readBatch).toHaveBeenCalledTimes(26)
    expect(a.study.featureInputs.map(f => f.themeId)).toEqual(dataset.rows.map(r => r.themeId))
    const b = await run()
    expect(a.study.cycleId).toBe(b.study.cycleId)
    expect(a.researchLock).toEqual(b.researchLock)
    expect(buildScientificM1EvaluationPlan(a.study).testOriginCount).toBe(13)
  })

  it('fails before reading features on a missing week, subsequent correction or wrong contract', async () => {
    const { run, schedule, source, lock } = fixture()
    await expect(run({ readSchedule: async () => schedule.slice(1) })).rejects.toThrow('missing origins')
    schedule[0].decisions.push({ evaluatedAt: '2029-01-01T09:00:00.000Z', eligible: true })
    await expect(run()).rejects.toThrow('origin mismatch')
    lock.sha256 = '0'.repeat(64)
    await expect(run()).rejects.toThrow('contract mismatch')
    expect(source.readBatch).not.toHaveBeenCalled()
  })

  it('rejects duplicate children and incomplete and mixed feature rows', async () => {
    const { run, source } = fixture()
    for (const variant of ['duplicate', 'missing', 'mixed']) {
      await expect(run({ readBatch: async id => {
        const b = await source.readBatch(id)
        const [first, ...rest] = b.inputs
        return {
          ...b, inputs: variant === 'duplicate' ? [first, ...b.inputs] : variant === 'missing' ? rest
            : [{ ...first, cutoffAt: '2026-01-01T00:00:00.000Z' }, ...rest],
        }
      } })).rejects.toThrow(/duplicate|input mismatch/)
    }
  })

  it('rejects a changed second read of either the labels or decision ledger', async () => {
    const { run, dataset, schedule } = fixture()
    await expect(run({
      readDataset: vi.fn().mockResolvedValueOnce(dataset).mockResolvedValue({ ...dataset, manifestSha256: 'f'.repeat(64) }),
    })).rejects.toThrow('changed during assembly')
    await expect(run({
      readSchedule: vi.fn().mockResolvedValueOnce(schedule).mockResolvedValue(schedule.slice(1)),
    })).rejects.toThrow('changed during assembly')
  })
})
