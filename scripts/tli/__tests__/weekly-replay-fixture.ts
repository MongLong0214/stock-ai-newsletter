import { addKoreanTradingDays, getKoreanTradingDateWindow } from '@/lib/tli/trading-calendar'
import { buildScientificM1Fixture } from '../learn/__tests__/offline-eval-scientific-m1-fixture'
import type { ScientificReplay } from '../learn/load-scientific-study'

export function synthetic(n = 18) {
  const origins = Array.from({ length: n }, (_, i) => {
    const originDate = addKoreanTradingDays('2026-01-05', i * 5)
    return { originDate, forecastCutoff: originDate + 'T09:00:00.000Z' }
  })
  const fixture = buildScientificM1Fixture('known_signal', origins, '2026-12-24T09:00:00.000Z')
  const rows = fixture.dataset.rows.map(r => ({
    ...r, gLogRatio: Math.min(1.5, Math.max(-1.5, r.gLogRatio)),
    futureDates: getKoreanTradingDateWindow({ baseDate: r.baseDate, startOffset: 1, endOffset: 5 }),
    finalizedAt: addKoreanTradingDays(r.baseDate, 6) + 'T09:00:00.000Z',
    labelSourceRunCompletedAt: addKoreanTradingDays(r.baseDate, 6) + 'T08:00:00.000Z',
  }))
  const featureInputs = fixture.featureInputs.map((f, index) => {
    const dates = getKoreanTradingDateWindow({ baseDate: f.baseDate, startOffset: -20, endOffset: -1 })
    return {
      ...f,
      interestRun: { ...f.interestRun!, sourceMaxDate: dates[19] },
      interestObservations: f.interestObservations.map((p, j) => ({
        ...p, tradingDate: dates[j], normalized: index % 2 ? j + 1 : 20 - j, rawValue: index % 2 ? j + 1 : 20 - j,
      })),
    }
  })
  const schedule = origins.map((o, i) => ({
    ...o, studyId: rows[i * 12].studyOriginManifestId, forecastId: rows[i * 12].forecastOriginManifestId,
    decisions: [{ eligible: true, evaluatedAt: addKoreanTradingDays(o.originDate, 7) + 'T08:00:00.000Z' }],
  }))
  const replay: ScientificReplay = {
    study: { ...fixture, dataset: { ...fixture.dataset, rows }, featureInputs }, schedule,
    researchLock: {
      studyContractId: fixture.dataset.manifest.study_contract_id,
      studyContractSha256: fixture.dataset.manifest.study_contract_sha256, studyOriginScheduleSha256: 'a'.repeat(64),
    },
  }
  const read = async (start: string, end: string) => {
    const days = getKoreanTradingDateWindow({ baseDate: end, startOffset: -19, endOffset: 0 })
    const o = addKoreanTradingDays(start, -1)
    return featureInputs.filter(f => f.baseDate === o).map((f, i) => ({
      id: 'run' + i, keyword_group_hash: f.newsObservations[0].queryHash,
      completed_at: addKoreanTradingDays(end, 1) + 'T08:00:00.000Z',
      points: days.map((day, j) => ({
        theme_id: f.themeId, keyword_epoch: 1, trading_date: day, normalized: i % 2 ? j + 1 : 20 - j,
      })).reverse(),
    }))
  }
  return { replay, read }
}
