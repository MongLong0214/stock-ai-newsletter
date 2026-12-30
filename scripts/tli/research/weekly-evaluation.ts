import {
  INITIAL_TRAIN_ORIGIN_COUNT, MIN_CLEAN_ORIGIN_COUNT, MIN_OOS_TEST_ORIGIN_COUNT, studyWalkForwardSchedule,
} from '@/lib/tli/eval/walk-forward'
import type { ScientificReplay } from '@/scripts/tli/learn/load-scientific-study'
import { runScientificM1OfflineEvaluation } from '@/scripts/tli/learn/run-scientific-m1-eval'
import type { WeeklyRehearsal } from './rehearse-weekly-m1'
import type { EpisodeCoverage } from './weekly-episode-coverage'
import { replayInterestPrecision } from './evaluate-interest-precision'
import { replayWeeklyPaths, type PathPanel } from './evaluate-weekly-paths'
import type { loadWeeklyPanel } from './weekly-replay-source'

type PanelResult = Awaited<ReturnType<typeof loadWeeklyPanel>>

/** Count only the non-abstaining rows at the fixed test origins, never all final labels. */
export function weeklyFloor(panel: PathPanel) {
  const dates = panel.origins.map(o => o.originDate).sort()
  const start = dates.length < INITIAL_TRAIN_ORIGIN_COUNT ? INITIAL_TRAIN_ORIGIN_COUNT
    : studyWalkForwardSchedule(dates).initialTrainOriginCount
  const tests = new Set(dates.slice(start))
  const pairs = panel.samples.filter(s => tests.has(s.baseDate))
  const positives = pairs.filter(s => s.label).length
  const reasons = []
  if (dates.length < MIN_CLEAN_ORIGIN_COUNT) reasons.push('clean_weeks')
  if (tests.size < MIN_OOS_TEST_ORIGIN_COUNT) reasons.push('test_weeks')
  if (pairs.length < 800) reasons.push('test_pairs')
  if (positives < 100) reasons.push('test_positives')
  return {
    cleanWeeks: dates.length, testWeeks: tests.size, testPairs: pairs.length, positives, reasons,
    minimum: { cleanWeeks: MIN_CLEAN_ORIGIN_COUNT, testWeeks: MIN_OOS_TEST_ORIGIN_COUNT, testPairs: 800, positives: 100 },
  }
}

function offline(
  replay: ScientificReplay, floor: ReturnType<typeof weeklyFloor>, workDir: string,
  evaluate: typeof runScientificM1OfflineEvaluation,
) {
  if (floor.reasons.length > 0) return { status: 'collecting' as const }
  const { study, researchLock } = replay
  const { report } = evaluate({
    study, studyLock: researchLock, workDir, trainedAt: study.dataset.manifest.max_base_date!,
  })
  const rows = report.predictions.filter(p => p.probability !== null)
  if (report.outerFoldCount !== floor.testWeeks || rows.length !== floor.testPairs
    || rows.filter(p => p.y).length !== floor.positives) throw new Error('weekly replay paired sample mismatch')
  const { delta_brier, power } = report.pairedInference
  return {
    status: 'evaluated' as const, folds: report.outerFoldCount, pairs: rows.length,
    deltaBrier: delta_brier.point, upper99: delta_brier.upper_99, positiveSkill: delta_brier.positive_skill,
    plannedOrigins: power.planned_origins, parityGoldenSha256: report.parityGoldenSha256,
  }
}

/** No registry write, experiment, release, or per-theme prediction leaves the research runner. */
export function evaluateWeeklyReplay(
  replay: ScientificReplay, { panel, coverage, phases }: PanelResult, workDir: string,
  evaluate = runScientificM1OfflineEvaluation,
) {
  const floor = weeklyFloor(panel)
  const hasHoldout = floor.testWeeks > 0
  const precision = hasHoldout ? replayInterestPrecision(panel) : null
  if (precision && (precision.paired.rows !== floor.testPairs || precision.paired.positives !== floor.positives)) {
    throw new Error('weekly precision paired sample mismatch')
  }
  const patterns = hasHoldout ? replayWeeklyPaths(panel) : null
  return {
    purpose: 'weekly-research-only' as const,
    asOf: replay.study.dataset.manifest.as_of_cutoff,
    lastOrigin: replay.study.dataset.manifest.max_base_date,
    datasetSha256: replay.study.dataset.manifestSha256,
    originScheduleSha256: replay.researchLock.studyOriginScheduleSha256,
    finalLabels: replay.study.dataset.rows.length,
    floor, phases, coverage, precision, patterns, model: offline(replay, floor, workDir, evaluate),
  }
}

export type WeeklyReport =
  | (ReturnType<typeof evaluateWeeklyReplay> & { episodes?: EpisodeCoverage; rehearsal?: WeeklyRehearsal | null })
  | { purpose: 'cycle_protected' }

export function weeklySummary(r: WeeklyReport): string {
  const header = '## TLI 주간 검증'
  if (r.purpose === 'cycle_protected') return header + '\n\n진행 중인 연구의 평가 기간을 보호하기 위해 재학습을 건너뛰었습니다.\n'
  const { floor: f, precision, patterns, model, episodes, phases, coverage, rehearsal } = r
  const target = f.minimum
  const hit = patterns?.peakWithin2
  const event = patterns?.interest5
  const fmt = (n: number) => (n * 100).toFixed(1) + '%'
  return [
    header, '',
    '- ' + r.lastOrigin + '까지 확정 ' + r.finalLabels + '건, 입력 제외 ' + r.coverage.abstain + '건',
    '- 적격 ' + f.cleanWeeks + '/' + target.cleanWeeks + '주, 독립 검증 ' + f.testWeeks + '/' + target.testWeeks + '주',
    '- 비교 가능 ' + f.testPairs + '/' + target.testPairs + '건, 관심도 10% 이상 상승 ' + f.positives + '/' + target.positives + '건',
    '- 단계 입력 · 상승 ' + phases.rising + '건, 냉각 ' + phases.cooling + '건, 기타 ' + phases.other + '건, 결측 ' + phases.missing + '건',
    precision && '- 단순 추세 확률 오차(낮을수록 좋음) · 정수 ' + precision.paired.brier.rounded.toFixed(5)
      + ', 소수 ' + precision.paired.brier.normalized.toFixed(5) + ', 단계 ' + precision.paired.brier.phase.toFixed(5),
    '- 이후 20거래일 경로 · 사용 가능 ' + coverage.usable + '건, 대기 ' + coverage.pending
      + '건, 응답 없음 ' + coverage.missing + '건, 불완전 ' + coverage.incomplete + '건, 변동 없음 ' + coverage.flat + '건',
    event && '- 5거래일 상승 확률 오차(' + event.n + '건) · 유사 사례 5개 ' + event.matchedBrier.toFixed(5)
      + ', 같은 주 무작위 5개 ' + event.randomFiveBrier.toFixed(5) + ', 같은 주 전체 ' + event.sameDatesBrier.toFixed(5),
    hit && '- 이후 20거래일 최고점 ±2일 적중(' + hit.n + '건) · 유사 사례 5개 ' + fmt(hit.matched) + ', 무작위 기준 ' + fmt(hit.control),
    episodes && '- 테마 생애 구간 · 종료 ' + episodes.closed + '건, 시작·종료 관측 ' + episodes.observed
      + '건, 정점 근거 일치 ' + episodes.supported + '건(' + episodes.distinctThemes + '개 테마), 감사 통과 '
      + episodes.audited + '건. 검증 최소 요건은 완료 구간 ' + episodes.minimumCompleted + '건',
    rehearsal && '- 사전 학습 시험 ' + rehearsal.pairs + '건 · M1 오차 ' + rehearsal.brier.toFixed(5)
      + ', 단계 기준 ' + rehearsal.phaseBrier.toFixed(5) + ', 개선 ' + rehearsal.improvedWeeks + '/' + rehearsal.folds.length + '주',
    model.status === 'collecting' ? '- 최소 표본 미달로 정식 모델 평가 대기'
      : '- 오프라인 모델 평가 완료 · 확률 오차 차이 ' + model.deltaBrier.toFixed(5)
        + ', 99% 상한 ' + model.upper99.toFixed(5) + ', 검정력 기준 ' + (model.plannedOrigins ? model.plannedOrigins + '주' : '미달'),
    '', '탐색 결과이며 모델 등록·공개에는 사용하지 않습니다.',
  ].filter(x => x !== null && x !== undefined).join('\n') + '\n'
}
