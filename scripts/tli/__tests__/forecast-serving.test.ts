/**
 * TCAR-018: Forecast Control Plane and Fail-Closed Serving Reader
 *
 * TDD RED phase — tests for serving reader, ship verdict writer, fail-closed policy.
 */

import { describe, expect, it, vi } from 'vitest'
import {
  readServingVersion,
  persistShipVerdictToControl,
  resolveShipVerdictCutoverReady,
  writeShipVerdictToControl,
  isServingAllowed,
  loadRollbackTarget,
  type ControlPlaneState,
} from '@/scripts/tli/comparison/forecast-serving'

const database = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase/server-client', () => ({ getServerSupabaseClient: () => database }))

// --- Test helpers ---

const makeControlState = (overrides: Partial<ControlPlaneState> = {}): ControlPlaneState => ({
  productionVersion: '2.0',
  servingStatus: 'shadow',
  cutoverReady: false,
  rollbackTargetVersion: '1.0',
  failClosedVerified: true,
  shipVerdictArtifactId: null,
  ...overrides,
})

describe('TCAR-018: readServingVersion', () => {
  it.each([null, '', '  '])('refuses an absent ship verdict %j despite ready flags', (shipVerdictArtifactId) => {
    const state = makeControlState({ servingStatus: 'production', cutoverReady: true, shipVerdictArtifactId })
    expect(readServingVersion(state)).toMatchObject({ serving: false, version: null, reason: 'missing_ship_verdict' })
  })

  it.each([
    { productionVersion: '' }, { productionVersion: '  ' }, { rollbackTargetVersion: '2.0' },
    { rollbackTargetVersion: ' 2.0 ' }, { failClosedVerified: 'false' as unknown as boolean },
  ])('rejects inconsistent production state %j', invalid => {
    const state = makeControlState({
      servingStatus: 'production', cutoverReady: true, shipVerdictArtifactId: 'approved-1', ...invalid,
    })
    expect(readServingVersion(state)).toMatchObject({ serving: false, version: null })
    if ('rollbackTargetVersion' in invalid) expect(loadRollbackTarget(state).available).toBe(false)
  })

  it('returns production version when serving and cutover ready', () => {
    const state = makeControlState({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      shipVerdictArtifactId: 'approved-1',
    })

    const result = readServingVersion(state)

    expect(result.version).toBe('2.0')
    expect(result.serving).toBe(true)
  })

  it('returns null version when not in production', () => {
    const state = makeControlState({ servingStatus: 'shadow' })
    const result = readServingVersion(state)

    expect(result.version).toBeNull()
    expect(result.serving).toBe(false)
  })

  it('returns null version when in production but not cutover ready', () => {
    const state = makeControlState({
      servingStatus: 'production',
      cutoverReady: false,
    })
    const result = readServingVersion(state)

    expect(result.version).toBeNull()
    expect(result.serving).toBe(false)
    expect(result.reason).toBe('cutover_not_ready')
  })

  it('returns null when fail-closed not verified (fail-closed policy)', () => {
    const state = makeControlState({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: false,
    })
    const result = readServingVersion(state)

    expect(result.version).toBeNull()
    expect(result.serving).toBe(false)
    expect(result.reason).toBe('fail_closed_not_verified')
  })

  it('returns null when rollback target is missing (fail-closed)', () => {
    const state = makeControlState({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: null,
    })
    const result = readServingVersion(state)

    expect(result.version).toBeNull()
    expect(result.serving).toBe(false)
    expect(result.reason).toBe('no_rollback_target')
  })

  it('returns null when rollback target is empty string (fail-closed)', () => {
    const state = makeControlState({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: '',
    })
    const result = readServingVersion(state)

    expect(result.version).toBeNull()
    expect(result.serving).toBe(false)
    expect(result.reason).toBe('no_rollback_target')
  })

  it('returns null when rollback target is whitespace (fail-closed)', () => {
    const state = makeControlState({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: '   ',
    })
    const result = readServingVersion(state)

    expect(result.version).toBeNull()
    expect(result.serving).toBe(false)
    expect(result.reason).toBe('no_rollback_target')
  })
})

describe('TCAR-018: writeShipVerdictToControl', () => {
  it('never creates a new control record when the version lookup fails', async () => {
    const db = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ error: { message: 'offline' } }),
      insert: vi.fn(), update: vi.fn(),
    }
    database.from.mockReturnValue(db)
    await expect(persistShipVerdictToControl({
      productionVersion: '2.0', rollbackTargetVersion: '1.0', verdictArtifactId: 'approved-1',
      bridgeCertified: true, failClosedVerified: true, cutoverRecommended: true,
    })).rejects.toThrow('failed to read forecast control')
    expect(db.insert).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  })

  it('cannot set cutover ready with a blank artifact id', () => {
    expect(writeShipVerdictToControl({ verdictArtifactId: '  ', cutoverRecommended: true }).cutover_ready).toBe(false)
  })

  it('sets cutover_ready=true when verdict recommends cutover', () => {
    const patch = writeShipVerdictToControl({
      verdictArtifactId: 'verdict-001',
      cutoverRecommended: true,
    })

    expect(patch.cutover_ready).toBe(true)
    expect(patch.ship_verdict_artifact_id).toBe('verdict-001')
  })

  it('sets cutover_ready=false when verdict does NOT recommend cutover', () => {
    const patch = writeShipVerdictToControl({
      verdictArtifactId: 'verdict-002',
      cutoverRecommended: false,
    })

    expect(patch.cutover_ready).toBe(false)
    expect(patch.ship_verdict_artifact_id).toBe('verdict-002')
  })
})

describe('TCAR-018: resolveShipVerdictCutoverReady', () => {
  it('requires both ship recommendation and bridge certification before cutover opens', () => {
    expect(resolveShipVerdictCutoverReady({
      cutoverRecommended: true,
      bridgeCertified: true,
    })).toBe(true)
    expect(resolveShipVerdictCutoverReady({
      cutoverRecommended: true,
      bridgeCertified: false,
    })).toBe(false)
    expect(resolveShipVerdictCutoverReady({
      cutoverRecommended: false,
      bridgeCertified: true,
    })).toBe(false)
  })
})

describe('TCAR-018: isServingAllowed', () => {
  it('returns true when all conditions met', () => {
    expect(isServingAllowed({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: '1.0',
    })).toBe(true)
  })

  it('returns false when no rollback target (fail-closed)', () => {
    expect(isServingAllowed({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: null,
    })).toBe(false)
  })

  it('returns false when rollback target is empty string (fail-closed)', () => {
    expect(isServingAllowed({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: '',
    })).toBe(false)
  })

  it('returns false when rollback target is whitespace (fail-closed)', () => {
    expect(isServingAllowed({
      servingStatus: 'production',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: '   ',
    })).toBe(false)
  })

  it('returns false when rolled back', () => {
    expect(isServingAllowed({
      servingStatus: 'rolled_back',
      cutoverReady: true,
      failClosedVerified: true,
      rollbackTargetVersion: '1.0',
    })).toBe(false)
  })

  it('returns false when disabled', () => {
    expect(isServingAllowed({
      servingStatus: 'disabled',
      cutoverReady: false,
      failClosedVerified: false,
      rollbackTargetVersion: null,
    })).toBe(false)
  })
})

describe('TCAR-018: loadRollbackTarget', () => {
  it('returns rollback version when available', () => {
    const result = loadRollbackTarget(makeControlState({ rollbackTargetVersion: '1.5' }))

    expect(result.version).toBe('1.5')
    expect(result.available).toBe(true)
  })

  it('returns unavailable when no rollback target', () => {
    const result = loadRollbackTarget(makeControlState({ rollbackTargetVersion: null }))

    expect(result.version).toBeNull()
    expect(result.available).toBe(false)
  })

  it('returns unavailable when rollback target is empty string', () => {
    const result = loadRollbackTarget(makeControlState({ rollbackTargetVersion: '' }))

    expect(result.available).toBe(false)
  })

  it('returns unavailable when rollback target is whitespace', () => {
    const result = loadRollbackTarget(makeControlState({ rollbackTargetVersion: '   ' }))

    expect(result.available).toBe(false)
  })
})
