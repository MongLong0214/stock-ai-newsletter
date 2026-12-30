import { beforeEach, describe, expect, it, vi } from 'vitest'

type DbError = { readonly message: string }
type QueryResult = {
  readonly data: readonly Record<string, unknown>[] | null
  readonly error: DbError | null
}

const materializeMocks = vi.hoisted(() => ({
  batchUpsert: vi.fn(),
  batchQuery: vi.fn(),
  buildEpisodesFromHistory: vi.fn(),
  rangeCallCount: 0,
  remove: vi.fn(async (): Promise<{ readonly error: DbError | null }> => ({ error: null })),
}))

vi.mock('@/lib/tli/analog/types', () => ({
  createDefaultPolicyVersions: vi.fn(() => ({ phase0: 'test' })),
}))

vi.mock('@/scripts/tli/ops/run-theme-state-history-backfill', () => ({
  backfillThemeStateHistory: vi.fn(async () => ({ insertedCount: 0 })),
}))

vi.mock('@/scripts/tli/themes/build-episode-registry', () => ({
  buildEpisodesFromHistory: materializeMocks.buildEpisodesFromHistory,
  inferEpisodesFromScores: vi.fn(() => []),
}))

vi.mock('@/scripts/tli/shared/supabase-batch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/scripts/tli/shared/supabase-batch')>()
  return {
    ...actual,
    batchQuery: materializeMocks.batchQuery,
    batchUpsert: materializeMocks.batchUpsert,
  }
})

vi.mock('@/scripts/tli/shared/supabase-admin', () => ({
  supabaseAdmin: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        order: vi.fn(() => ({
          range: vi.fn(async (): Promise<QueryResult> => {
            const data = materializeMocks.rangeCallCount === 0
              ? [
                  {
                    id: 'theme-1',
                    name: '테마',
                    is_active: true,
                    first_spike_date: null,
                    created_at: '2026-01-01T00:00:00.000Z',
                    updated_at: '2026-01-01T00:00:00.000Z',
                  },
                ]
              : []
            materializeMocks.rangeCallCount += 1
            return { data, error: null }
          }),
        })),
      })),
      delete: vi.fn(() => ({
        in: materializeMocks.remove,
      })),
      insert: vi.fn(async (): Promise<{ readonly error: DbError | null }> => ({ error: null })),
    })),
  },
}))

vi.mock('@/lib/tli/date-utils', () => ({
  getKSTDateString: vi.fn(() => '2026-03-20'),
}))

describe('phase0 materialization partial upsert handling', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    materializeMocks.rangeCallCount = 0
    materializeMocks.batchQuery.mockResolvedValue([])
    materializeMocks.buildEpisodesFromHistory.mockReturnValue([
      {
        theme_id: 'theme-1',
        episode_number: 1,
        boundary_source_start: 'observed',
        boundary_source_end: null,
        episode_start: '2026-01-01',
        episode_end: null,
        is_active: true,
        multi_peak: false,
        primary_peak_date: null,
        peak_score: null,
        policy_versions: {},
      },
    ])
    // batchUpsert (default options) already fails loud internally on any upsert failure —
    // simulate that same real contract instead of resolving with a failedCount for a caller to re-check.
    materializeMocks.batchUpsert.mockImplementation(
      async (_table: string, rows: readonly unknown[], _onConflict: string, label: string) => {
        throw new Error(`${label} 전량 저장 실패 (${rows.length}건)`)
      },
    )
  })

  it('time-series loaders read few themes per statement in index order (2026-12-16 statement timeout)', async () => {
    const { materializePhase0Artifacts } = await import('@/scripts/tli/comparison/materialize-phase0-artifacts')
    await materializePhase0Artifacts().catch(() => undefined)

    const expected: Record<string, readonly string[]> = {
      lifecycle_scores: ['theme_id', 'calculated_at'],
      interest_metrics: ['theme_id', 'time'],
      news_metrics: ['theme_id', 'time'],
    }
    for (const [table, orderColumns] of Object.entries(expected)) {
      const call = materializeMocks.batchQuery.mock.calls.find((args: unknown[]) => args[0] === table)
      expect(call, table).toBeDefined()
      const [, , , filters, column, options] = call as [string, string, string[], (q: unknown) => unknown, string, { chunkSize?: number }]
      const orders: string[] = []
      const query = { order: (name: string) => { orders.push(name); return query } }
      filters(query)
      expect(column).toBe('theme_id')
      expect(orders, table).toEqual(orderColumns)
      expect(options.chunkSize, table).toBeLessThanOrEqual(3)
    }
  })

  it('preserves existing snapshots if the replacement registry is empty or contains duplicate identities', async () => {
    const { materializePhase0Artifacts } = await import('@/scripts/tli/comparison/materialize-phase0-artifacts')
    const episode = { theme_id: 'theme-1', episode_number: 1, episode_start: '2026-01-01', is_active: true }
    materializeMocks.batchQuery.mockImplementation(async (table: string) =>
      table === 'query_snapshot_v1' ? [{ id: 'snapshot-1' }] : table === 'episode_registry_v1' ? [episode] : [])
    for (const seeds of [[], [episode, episode], [{ ...episode, theme_id: 'other' }]]) {
      materializeMocks.rangeCallCount = 0
      materializeMocks.buildEpisodesFromHistory.mockReturnValue(seeds)
      await expect(materializePhase0Artifacts()).rejects.toThrow('phase0 episode registry preflight')
      expect(materializeMocks.remove).not.toHaveBeenCalled()
      expect(materializeMocks.batchUpsert).not.toHaveBeenCalled()
    }
  })

  it('throws instead of reporting success when phase0 episode upsert is partially persisted', async () => {
    // Given: phase0 materialization builds an episode row and storage reports an upsert failure.
    const { materializePhase0Artifacts } = await import('@/scripts/tli/comparison/materialize-phase0-artifacts')

    // When/Then: the materialization surface fails loudly instead of returning success counts.
    await expect(materializePhase0Artifacts()).rejects.toThrow(/phase0 episode registry/i)
  })

  it('preserves an existing peak when a close rebuild produces a null peak', async () => {
    // Given: a previously active registry row already has a peak, but the close rebuild cannot recompute one.
    materializeMocks.buildEpisodesFromHistory.mockReturnValue([
      {
        theme_id: 'theme-1',
        episode_number: 1,
        boundary_source_start: 'observed',
        boundary_source_end: 'observed',
        episode_start: '2026-01-01',
        episode_end: '2026-07-06',
        is_active: false,
        multi_peak: false,
        primary_peak_date: null,
        peak_score: null,
        policy_versions: {},
      },
    ])
    materializeMocks.batchQuery.mockImplementation(async (table: string) => {
      if (table !== 'episode_registry_v1') return []
      return [
        {
          id: 'episode-1',
          theme_id: 'theme-1',
          episode_number: 1,
          boundary_source_start: 'inferred-v1',
          boundary_source_end: null,
          episode_start: '2026-01-01',
          episode_end: null,
          is_active: true,
          multi_peak: false,
          primary_peak_date: '2026-03-05',
          peak_score: 64.14,
          policy_versions: {},
        },
      ]
    })
    materializeMocks.batchUpsert.mockResolvedValue(0)
    const { materializePhase0Artifacts } = await import('@/scripts/tli/comparison/materialize-phase0-artifacts')

    // When: phase0 materializes the episode registry.
    await materializePhase0Artifacts()

    // Then: the registry upsert preserves the non-null peak instead of writing null over it.
    const episodeUpsert = materializeMocks.batchUpsert.mock.calls.find(([table]) => table === 'episode_registry_v1')
    expect(episodeUpsert).toBeDefined()
    const rows = episodeUpsert?.[1] as ReadonlyArray<{ readonly primary_peak_date: string | null; readonly peak_score: number | null }>
    expect(rows[0]).toMatchObject({
      primary_peak_date: '2026-03-05',
      peak_score: 64.14,
    })
  })
})
