import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const db = vi.hoisted(() => ({ load: vi.fn(), board: vi.fn() }))
vi.mock('next/cache', () => ({ unstable_cache: (callback: unknown) => callback }))
vi.mock('@/lib/supabase', () => ({ isSupabasePlaceholder: false }))
vi.mock('@/lib/supabase/server-client', () => ({ getServerSupabaseClient: () => ({}) }))
vi.mock('./load-outlook', () => ({
  outlookBaseDate: () => '2026-12-30', loadModel: db.load, loadBoard: db.board, loadWeek: vi.fn(),
}))

const theme = 'aaaa1111-1111-4111-8111-111111111111'
const request = (id = theme) => GET(new Request('http://localhost/api/tli/search-outlook?themeId=' + id))

describe('GET /api/tli/search-outlook', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.load.mockResolvedValue({ internal: 'sensitive' })
    db.board.mockResolvedValue({ [theme]: { method: 'search-trend-v1' }, other: { blocked: true } })
  })
  it('잘못된 테마는 DB 조회 전에 거부한다', async () => {
    expect((await request('')).status).toBe(400)
    expect((await request('invalid')).status).toBe(400)
    expect(db.load).not.toHaveBeenCalled()
  })
  it('개별 전망만 공개하고 내부 입력과 다른 테마는 보내지 않는다', async () => {
    const res = await request(theme.toUpperCase())
    expect(await res.json()).toEqual({ success: true, data: { method: 'search-trend-v1' } })
    expect(res.headers.get('Cache-Control')).toContain('max-age=60')
  })
  it('유효한 입력이 없는 테마의 숫자를 다른 테마로 대체하지 않는다', async () => {
    expect(await (await request(theme.replace('aaaa', 'bbbb'))).json()).toEqual({ success: true, data: null })
  })
  it('검증 실패 시 전체 추정이 보류된다', async () => {
    db.load.mockResolvedValue(null)
    expect(await (await request()).json()).toEqual({ success: true, data: null, metadata: { reason: 'quality' } })
    expect(db.board).not.toHaveBeenCalled()
  })
  it('DB 오류를 성공이나 관측 부족으로 처리하지 않는다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      db.load.mockRejectedValue(new Error('private-message'))
      const res = await request()
      expect(res.status).toBe(500)
      expect(await res.text()).not.toContain('private-message')
    } finally {
      log.mockRestore()
    }
  })
})
