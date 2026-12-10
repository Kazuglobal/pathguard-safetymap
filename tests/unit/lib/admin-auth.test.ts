import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockGetUser = vi.fn()
const mockFrom = vi.fn()
const mockSelect = vi.fn()
const mockEq = vi.fn()
const mockMaybeSingle = vi.fn()

vi.mock('@/lib/supabase-server', () => ({
  createServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}))

import { getCurrentUserAdminStatus, verifyAdminRequest } from '@/lib/admin-auth'

const ADMIN_EMAIL = 'admin@example.com'
const CONFIRMED_AT = '2026-01-01T00:00:00.000Z'

describe('admin-auth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('ADMIN_EMAILS', ADMIN_EMAIL)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockFrom.mockReturnValue({ select: mockSelect })
    mockSelect.mockReturnValue({ eq: mockEq })
    mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('未認証ユーザーは管理者ではない', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    })

    const status = await getCurrentUserAdminStatus()

    expect(status).toEqual({
      isAuthenticated: false,
      isAdmin: false,
    })
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('管理者メールは role 照会なしで管理者扱いになる', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-1', email: ADMIN_EMAIL, email_confirmed_at: CONFIRMED_AT } },
      error: null,
    })

    const status = await getCurrentUserAdminStatus()

    expect(status).toEqual({
      isAuthenticated: true,
      isAdmin: true,
    })
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('管理者メールでないユーザーは profile.role=admin でも管理者扱いしない', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-2', email: 'member@example.com' } },
      error: null,
    })
    mockMaybeSingle.mockResolvedValueOnce({
      data: { role: 'admin' },
      error: null,
    })

    const status = await getCurrentUserAdminStatus()

    expect(status).toEqual({
      isAuthenticated: true,
      isAdmin: false,
    })
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('旧テスト用フラグが残っていても固定のテストアカウントに権限を付与しない', async () => {
    vi.stubEnv('ALLOW_TEST_ADMIN', 'true')
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-test', email: 'admin@test.com', email_confirmed_at: CONFIRMED_AT } },
      error: null,
    })

    await expect(verifyAdminRequest()).resolves.toMatchObject({ authorized: false, status: 403 })
  })

  it('許可リストのメールでも確認済みのメールがなければ拒否する', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-unconfirmed', email: ADMIN_EMAIL } },
      error: null,
    })

    const status = await getCurrentUserAdminStatus()

    expect(status).toEqual({ isAuthenticated: true, isAdmin: false })
  })

  it('非管理者メールは profile.role を照会せず管理者として扱わない', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-3', email: 'member@example.com' } },
      error: null,
    })

    const status = await getCurrentUserAdminStatus()

    expect(status).toEqual({
      isAuthenticated: true,
      isAdmin: false,
    })
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('verifyAdminRequest は未認証時に 401 を返す', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    })

    const result = await verifyAdminRequest()

    expect(result).toEqual({
      authorized: false,
      status: 401,
      error: '認証が必要です',
    })
  })

  it('verifyAdminRequest は非管理者に 403 を返す', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-4', email: 'member@example.com' } },
      error: null,
    })
    mockMaybeSingle.mockResolvedValueOnce({
      data: { role: 'member' },
      error: null,
    })

    const result = await verifyAdminRequest()

    expect(result).toEqual({
      authorized: false,
      status: 403,
      error: '管理者権限が必要です',
    })
  })

  it('verifyAdminRequest は管理者を通す', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'u-5', email: ADMIN_EMAIL, email_confirmed_at: CONFIRMED_AT } },
      error: null,
    })

    const result = await verifyAdminRequest()

    expect(result).toEqual({
      authorized: true,
    })
  })
})
