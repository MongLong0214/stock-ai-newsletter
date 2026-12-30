/** Scheduled by the existing read-only weekly workflow. No writes to the database or to Git. */
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadScientificReplay, retryRead } from '@/scripts/tli/learn/load-scientific-study'
import { supabaseAdmin } from '@/scripts/tli/shared/supabase-admin'
import { evaluateWeeklyReplay, weeklySummary, type WeeklyReport } from './weekly-evaluation'
import { loadEpisodeCoverage } from './weekly-episode-coverage'
import { rehearseWeeklyM1, weeklyFailure } from './rehearse-weekly-m1'
import { loadWeeklyPanel } from './weekly-replay-source'

async function protectedCycle() {
  return retryRead(async () => {
    const { data, error } = await supabaseAdmin.from('tli_experiment_cycles').select('id')
      .in('status', ['draft', 'frozen', 'running', 'safety_hold', 'ready_for_decision', 'promoted_internal']).limit(1)
    if (error || !data) throw new Error(error?.message ?? 'cycle status unavailable')
    return data.length !== 0
  }, 'cycle status')
}

async function run(): Promise<WeeklyReport> {
  if (await protectedCycle()) return { purpose: 'cycle_protected' }
  const asOf = new Date().toISOString()
  const replay = await loadScientificReplay(asOf)
  console.info('확정 자료 확인', replay.schedule.length + '주', replay.study.dataset.rows.length + '건')
  const inputs = await loadWeeklyPanel(replay)
  const episodes = await loadEpisodeCoverage(asOf)
  const dir = mkdtempSync(join(tmpdir(), 'weekly-study-'))
  try {
    if (await protectedCycle()) return { purpose: 'cycle_protected' }
    // The Python child processes only need local files. The initialized read client keeps its own config.
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    const report = evaluateWeeklyReplay(replay, inputs, dir)
    const rehearsal = report.model.status !== 'evaluated' && report.support.firstSupported && report.precision
      ? rehearseWeeklyM1(replay, inputs.panel, report.precision, dir) : null
    return await protectedCycle() ? { purpose: 'cycle_protected' } : { ...report, episodes, rehearsal }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

run().then(report => {
  const summary = weeklySummary(report)
  writeFileSync('tli-weekly-replay.json', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 })
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
  console.log(summary)
}).catch(error => {
  console.error('Weekly research failed:', weeklyFailure(error))
  process.exitCode = 1
})
