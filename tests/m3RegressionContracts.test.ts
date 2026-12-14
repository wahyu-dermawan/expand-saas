import { afterEach, describe, expect, it, vi } from 'vitest'

describe('M3 Regression Contracts: apiClient HTML handling & ensureUserBootstrap deduplication', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('REG-M3-01: apiClient rejects 200 text/html SPA rewrite responses for Couple APIs while fetchLaunchConfig falls back cleanly', async () => {
    vi.resetModules()
    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: true,
      app: {},
      auth: {
        currentUser: {
          uid: 'uid-qa-1',
          getIdToken: vi.fn(async () => 'mock-id-token'),
        },
      },
      db: {},
    }))

    const htmlBody = '<!doctype html><html lang="id"><head><title>Expense Kita</title></head><body></body></html>'
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () => htmlBody,
    }))
    vi.stubGlobal('fetch', fetchMock)

    const {
      DEFAULT_LAUNCH_CONFIG,
      acceptCoupleInvite,
      createCoupleInvite,
      fetchLaunchConfig,
      unpairCouple,
    } = await import('../src/services/apiClient')

    await expect(createCoupleInvite()).rejects.toThrow(/Mode Pasangan|API backend|VITE_API_BASE_URL/i)
    await expect(acceptCoupleInvite('AB12CD')).rejects.toThrow(/Mode Pasangan|API backend|VITE_API_BASE_URL/i)
    await expect(unpairCouple()).rejects.toThrow(/Mode Pasangan|API backend|VITE_API_BASE_URL/i)

    const launchConfig = await fetchLaunchConfig()
    expect(launchConfig).toEqual(DEFAULT_LAUNCH_CONFIG)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('REG-M3-02: apiClient rejects malformed/empty JSON with 200 OK and returns parsed payload on valid JSON', async () => {
    vi.resetModules()
    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: true,
      app: {},
      auth: {
        currentUser: {
          uid: 'uid-qa-2',
          getIdToken: vi.fn(async () => 'mock-id-token'),
        },
      },
      db: {},
    }))

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => 'not-json',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
        text: async () => JSON.stringify({ code: 'KITA88', expiresAt: 1799999999000 }),
      })
    vi.stubGlobal('fetch', fetchMock)

    const { createCoupleInvite } = await import('../src/services/apiClient')

    await expect(createCoupleInvite()).rejects.toThrow()
    await expect(createCoupleInvite()).rejects.toThrow()
    await expect(createCoupleInvite()).resolves.toEqual({
      code: 'KITA88',
      expiresAt: 1799999999000,
    })
  })

  it('REG-M3-03: ensureUserBootstrap deduplicates concurrent calls per uid and allows subsequent/other-uid calls', async () => {
    vi.resetModules()

    const existingUids = new Set<string>()
    let releaseGetDoc!: () => void
    const firstGetDocGate = new Promise<void>((resolve) => {
      releaseGetDoc = resolve
    })

    const getDocMock = vi.fn(async (ref: { col: string; id: string }) => {
      if (ref.id === 'uid-race-1' && getDocMock.mock.calls.length === 1) {
        await firstGetDocGate
      }
      return {
        exists: () => existingUids.has(ref.id),
      }
    })

    const batchSetMock = vi.fn((ref: { col: string; id: string }) => {
      if (ref.col === 'users') {
        existingUids.add(ref.id)
      }
    })
    const batchCommitMock = vi.fn(async () => undefined)

    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: true,
      app: {},
      auth: {},
      db: { __mock: true },
    }))
    vi.doMock('firebase/auth', () => ({
      createUserWithEmailAndPassword: vi.fn(),
      sendPasswordResetEmail: vi.fn(),
      signInWithEmailAndPassword: vi.fn(),
      signOut: vi.fn(),
    }))
    vi.doMock('firebase/firestore', () => ({
      doc: (_db: unknown, col: string, id: string) => ({ col, id, path: `${col}/${id}` }),
      getDoc: getDocMock,
      writeBatch: () => ({
        set: batchSetMock,
        commit: batchCommitMock,
      }),
    }))

    const { ensureUserBootstrap } = await import('../src/services/authService')

    const userA = {
      uid: 'uid-race-1',
      email: 'race-a@example.com',
      displayName: 'User A',
      photoURL: null,
    } as never

    const userB = {
      uid: 'uid-race-2',
      email: 'race-b@example.com',
      displayName: 'User B',
      photoURL: null,
    } as never

    // Simulate concurrent registerWithEmail + onAuthStateChanged for the same uid
    const p1 = ensureUserBootstrap(userA)
    const p2 = ensureUserBootstrap(userA)
    expect(p1).toBe(p2)

    releaseGetDoc()
    await Promise.all([p1, p2])

    expect(getDocMock).toHaveBeenCalledTimes(1)
    expect(batchCommitMock).toHaveBeenCalledTimes(1)
    expect(batchSetMock).toHaveBeenCalledTimes(2)

    // Subsequent call for userA after settlement should check getDoc again (map cleaned up) and skip commit since doc exists
    await ensureUserBootstrap(userA)
    expect(getDocMock).toHaveBeenCalledTimes(2)
    expect(batchCommitMock).toHaveBeenCalledTimes(1)

    // Different uid executes its own bootstrap independently
    await ensureUserBootstrap(userB)
    expect(getDocMock).toHaveBeenCalledTimes(3)
    expect(batchCommitMock).toHaveBeenCalledTimes(2)
  })

  it('REG-M3-04: ensureUserBootstrap clears in-flight entry on error so retry succeeds', async () => {
    vi.resetModules()

    let shouldFail = true
    const getDocMock = vi.fn(async () => ({ exists: () => false }))
    const batchCommitMock = vi.fn(async () => {
      if (shouldFail) {
        shouldFail = false
        throw new Error('transient network error')
      }
    })

    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: true,
      app: {},
      auth: {},
      db: { __mock: true },
    }))
    vi.doMock('firebase/auth', () => ({
      createUserWithEmailAndPassword: vi.fn(),
      sendPasswordResetEmail: vi.fn(),
      signInWithEmailAndPassword: vi.fn(),
      signOut: vi.fn(),
    }))
    vi.doMock('firebase/firestore', () => ({
      doc: (_db: unknown, col: string, id: string) => ({ col, id, path: `${col}/${id}` }),
      getDoc: getDocMock,
      writeBatch: () => ({
        set: vi.fn(),
        commit: batchCommitMock,
      }),
    }))

    const { ensureUserBootstrap } = await import('../src/services/authService')
    const user = {
      uid: 'uid-retry-1',
      email: 'retry@example.com',
      displayName: 'Retry User',
      photoURL: null,
    } as never

    await expect(ensureUserBootstrap(user)).rejects.toThrow('transient network error')
    await expect(ensureUserBootstrap(user)).resolves.toBeUndefined()
    expect(batchCommitMock).toHaveBeenCalledTimes(2)
  })
})
