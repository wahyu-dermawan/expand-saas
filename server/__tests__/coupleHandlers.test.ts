import { describe, it, expect } from 'vitest'
import {
  handleAcceptInvite,
  handleCreateInvite,
  handleUnpair,
} from '../handlers/coupleHandlers.js'
import { createInMemoryAdmin, createMockReqRes, makeUserDoc } from './inMemoryAdmin.js'

const ALLOWED_USER_KEYS = new Set(['uid', 'profile', 'settings', 'billing', 'couple'])

describe('Couple Handlers (invite, accept, unpair)', () => {
  it('creates 6-char unambiguous code with 24h TTL and rejects missing Bearer token', async () => {
    const admin = createInMemoryAdmin()
    admin.tokens.set('tok-a', { uid: 'uidA', name: 'Wahyu' })
    admin.seed('users/uidA', makeUserDoc('uidA', { displayName: 'Wahyu' }))

    const unauth = createMockReqRes({ method: 'POST', body: {} })
    await handleCreateInvite(unauth.req, unauth.res, { db: admin.db, auth: admin.auth })
    expect(unauth.res.statusCode).toBe(401)

    const now = 1_765_000_000_000
    const { req, res } = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: {},
    })
    await handleCreateInvite(req, res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(res.statusCode).toBe(200)
    const body = res.body as { code: string; expiresAt: number }
    expect(body.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
    expect(body.expiresAt).toBe(now + 86_400_000)

    const inviteDoc = admin.getData(`coupleInvites/${body.code}`)
    expect(inviteDoc).toMatchObject({
      code: body.code,
      creatorUid: 'uidA',
      inviterUid: 'uidA',
      used: false,
      usedAt: null,
    })
  })

  it('enforces annual pair limit (429 at >= 2) and resets when WIB year advances', async () => {
    const admin = createInMemoryAdmin()
    admin.tokens.set('tok-a', { uid: 'uidA' })
    admin.seed(
      'users/uidA',
      makeUserDoc('uidA', {
        couple: {
          coupleId: null,
          partnerUid: null,
          partnerName: null,
          inheritedPro: false,
          inheritedProExpiresAt: null,
          lastUnpairedAt: 1_760_000_000_000,
          pairCountThisYear: 2,
          pairCountYear: 2026,
        },
      }),
    )

    // Dec 31 2026 16:59:59 UTC == Dec 31 2026 23:59:59 WIB (still 2026)
    const wib2026End = Date.UTC(2026, 11, 31, 16, 59, 59)
    const blocked = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: {},
    })
    await handleCreateInvite(blocked.req, blocked.res, {
      db: admin.db,
      auth: admin.auth,
      now: () => wib2026End,
    })
    expect(blocked.res.statusCode).toBe(429)

    // Dec 31 2026 17:00:00 UTC == Jan 01 2027 00:00:00 WIB (year rolled to 2027)
    const wib2027Start = Date.UTC(2026, 11, 31, 17, 0, 0)
    const allowed = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: {},
    })
    await handleCreateInvite(allowed.req, allowed.res, {
      db: admin.db,
      auth: admin.auth,
      now: () => wib2027Start,
    })
    expect(allowed.res.statusCode).toBe(200)
  })

  it('rejects malformed (400), missing (404), expired (410), used (409), self (409), and paired (409) accepts', async () => {
    const admin = createInMemoryAdmin()
    const now = 1_765_000_000_000
    admin.tokens.set('tok-a', { uid: 'uidA' })
    admin.tokens.set('tok-b', { uid: 'uidB' })
    admin.tokens.set('tok-c', { uid: 'uidC' })
    admin.seed('users/uidA', makeUserDoc('uidA'))
    admin.seed('users/uidB', makeUserDoc('uidB'))
    admin.seed(
      'users/uidC',
      makeUserDoc('uidC', {
        couple: { coupleId: 'existing-couple', partnerUid: 'uidZ' },
      }),
    )
    admin.seed('coupleInvites/EXP234', {
      code: 'EXP234',
      creatorUid: 'uidA',
      expiresAt: now - 1,
      used: false,
      usedAt: null,
    })
    admin.seed('coupleInvites/USED23', {
      code: 'USED23',
      creatorUid: 'uidA',
      expiresAt: now + 60_000,
      used: true,
      usedAt: now - 500,
    })
    admin.seed('coupleInvites/AK2345', {
      code: 'AK2345',
      creatorUid: 'uidA',
      expiresAt: now + 60_000,
      used: false,
      usedAt: null,
    })

    for (const bad of ['', 'ABC', 'ABCDEFG', 'ABC0O1', 'ABC1I2']) {
      const r = createMockReqRes({
        method: 'POST',
        headers: { authorization: 'Bearer tok-b' },
        body: { code: bad },
      })
      await handleAcceptInvite(r.req, r.res, { db: admin.db, auth: admin.auth, now: () => now })
      expect(r.res.statusCode).toBe(400)
    }

    const r404 = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-b' },
      body: { code: 'ZZZZZZ' },
    })
    await handleAcceptInvite(r404.req, r404.res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(r404.res.statusCode).toBe(404)

    const r410 = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-b' },
      body: { code: 'EXP234' },
    })
    await handleAcceptInvite(r410.req, r410.res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(r410.res.statusCode).toBe(410)

    const rUsed = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-b' },
      body: { code: 'USED23' },
    })
    await handleAcceptInvite(rUsed.req, rUsed.res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(rUsed.res.statusCode).toBe(409)

    const rSelf = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: { code: 'AK2345' },
    })
    await handleAcceptInvite(rSelf.req, rSelf.res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(rSelf.res.statusCode).toBe(409)

    const rPaired = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-c' },
      body: { code: 'AK2345' },
    })
    await handleAcceptInvite(rPaired.req, rPaired.res, {
      db: admin.db,
      auth: admin.auth,
      now: () => now,
    })
    expect(rPaired.res.statusCode).toBe(409)
  })

  it('links couple atomically with memberUids+uids, syncs inheritedPro, and preserves users top-level schema', async () => {
    const admin = createInMemoryAdmin()
    const now = 1_765_000_000_000
    admin.tokens.set('tok-a', { uid: 'uidA' })
    admin.tokens.set('tok-b', { uid: 'uidB' })
    admin.seed(
      'users/uidA',
      makeUserDoc('uidA', {
        displayName: 'Wahyu',
        billing: { plan: 'pro_lifetime', status: 'active', proExpiresAt: null, lifetimeSeatNumber: 7 },
      }),
    )
    admin.seed('users/uidB', makeUserDoc('uidB', { displayName: 'Dini' }))

    const inv = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: {},
    })
    await handleCreateInvite(inv.req, inv.res, { db: admin.db, auth: admin.auth, now: () => now })
    const { code } = inv.res.body as { code: string }

    const acc = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-b' },
      body: { code: code.toLowerCase() },
    })
    await handleAcceptInvite(acc.req, acc.res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(acc.res.statusCode).toBe(200)
    const body = acc.res.body as Record<string, unknown>
    expect(body).toMatchObject({
      partnerUid: 'uidA',
      partnerName: 'Wahyu',
      inheritedPro: true,
      inheritedProExpiresAt: null,
    })

    const coupleDoc = admin.getData(`couples/${String(body.coupleId)}`)
    expect(coupleDoc?.memberUids).toEqual(['uidA', 'uidB'])
    expect(coupleDoc?.uids).toEqual(['uidA', 'uidB'])
    expect(coupleDoc?.status).toBe('active')

    const uA = admin.getData('users/uidA')!
    const uB = admin.getData('users/uidB')!
    for (const k of Object.keys(uA)) expect(ALLOWED_USER_KEYS.has(k)).toBe(true)
    for (const k of Object.keys(uB)) expect(ALLOWED_USER_KEYS.has(k)).toBe(true)
    expect((uA.couple as Record<string, unknown>).inheritedPro).toBe(false)
    expect((uB.couple as Record<string, unknown>).inheritedPro).toBe(true)
  })

  it('unpair archives snapshot, clears inheritedPro, resets pockets to private, remaps partner-pocket txs, and chunks > 450 ops', async () => {
    const admin = createInMemoryAdmin()
    const now = 1_765_000_000_000
    admin.tokens.set('tok-a', { uid: 'uidA' })
    admin.seed('couples/c1', {
      id: 'c1',
      memberUids: ['uidA', 'uidB'],
      uids: ['uidA', 'uidB'],
      status: 'active',
      createdAt: now - 10_000,
      createdByUid: 'uidA',
    })
    admin.seed(
      'users/uidA',
      makeUserDoc('uidA', {
        displayName: 'Wahyu',
        couple: {
          coupleId: 'c1',
          partnerUid: 'uidB',
          partnerName: 'Dini',
          inheritedPro: false,
          inheritedProExpiresAt: null,
          pairCountThisYear: 1,
          pairCountYear: 2025,
        },
      }),
    )
    admin.seed(
      'users/uidB',
      makeUserDoc('uidB', {
        displayName: 'Dini',
        couple: {
          coupleId: 'c1',
          partnerUid: 'uidA',
          partnerName: 'Wahyu',
          inheritedPro: true,
          inheritedProExpiresAt: null,
          pairCountThisYear: 1,
          pairCountYear: 2025,
        },
      }),
    )

    admin.seed('pockets/pocket-main-uidA', {
      id: 'pocket-main-uidA',
      ownerUid: 'uidA',
      coupleId: null,
      visibility: 'private',
      archived: false,
      readableUids: ['uidA'],
      writableUids: ['uidA'],
    })
    admin.seed('pockets/pocket-main-uidB', {
      id: 'pocket-main-uidB',
      ownerUid: 'uidB',
      coupleId: null,
      visibility: 'private',
      archived: false,
      readableUids: ['uidB'],
      writableUids: ['uidB'],
    })
    admin.seed('pockets/p-shared-a', {
      id: 'p-shared-a',
      ownerUid: 'uidA',
      coupleId: 'c1',
      visibility: 'shared',
      archived: false,
      readableUids: ['uidA', 'uidB'],
      writableUids: ['uidA', 'uidB'],
    })
    admin.seed('categories/cat-custom-1', {
      id: 'cat-custom-1',
      ownerUid: 'uidA',
      coupleId: 'c1',
      isCustom: true,
      readableUids: ['uidA', 'uidB'],
    })

    // Seed 460 shared transactions (including one created by uidB inside uidA's shared pocket)
    for (let i = 0; i < 460; i++) {
      const createdByUid = i === 0 ? 'uidB' : 'uidA'
      admin.seed(`transactions/tx-${i}`, {
        id: `tx-${i}`,
        pocketId: 'p-shared-a',
        createdByUid,
        readableUids: ['uidA', 'uidB'],
        writableUids: ['uidA', 'uidB'],
      })
    }

    const { req, res } = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: {},
    })
    await handleUnpair(req, res, { db: admin.db, auth: admin.auth, now: () => now })
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({
      ok: true,
      archivedCoupleId: 'c1',
      unsharedPocketsCount: 1,
    })

    // 460 txs + 1 pocket + 1 category = 462 updates => 2 batches (450 + 12)
    expect(admin.batchCommitCount).toBe(2)

    const coupleDoc = admin.getData('couples/c1')
    expect(coupleDoc?.status).toBe('archived')
    expect(coupleDoc?.archivedAt).toBe(now)
    expect((coupleDoc?.snapshot as Record<string, unknown>)?.unsharedPocketsCount).toBe(1)

    const pocket = admin.getData('pockets/p-shared-a')
    expect(pocket?.coupleId).toBeNull()
    expect(pocket?.visibility).toBe('private')
    expect(pocket?.readableUids).toEqual(['uidA'])
    expect(pocket?.writableUids).toEqual(['uidA'])

    const cat = admin.getData('categories/cat-custom-1')
    expect(cat?.coupleId).toBeNull()
    expect(cat?.readableUids).toEqual(['uidA'])

    // Partner B's tx in A's shared pocket was remapped to B's Dompet Utama
    const partnerTx = admin.getData('transactions/tx-0')
    expect(partnerTx?.readableUids).toEqual(['uidB'])
    expect(partnerTx?.writableUids).toEqual(['uidB'])
    expect(partnerTx?.pocketId).toBe('pocket-main-uidB')

    const uB = admin.getData('users/uidB')!
    expect((uB.couple as Record<string, unknown>).coupleId).toBeNull()
    expect((uB.couple as Record<string, unknown>).inheritedPro).toBe(false)
    expect((uB.couple as Record<string, unknown>).pairCountThisYear).toBe(1)
  })
})
