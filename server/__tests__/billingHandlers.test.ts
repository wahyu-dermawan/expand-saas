import { createHmac } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  handleGetLaunchConfig,
  handleMayarWebhook,
} from '../handlers/billingHandlers.js'
import { createInMemoryAdmin, createMockReqRes, makeUserDoc } from './inMemoryAdmin.js'

const ALLOWED_USER_KEYS = new Set(['uid', 'profile', 'settings', 'billing', 'couple'])
const TEST_SECRET = 'mayar-secret-xyz'

describe('Billing Handlers (launch-config & mayar-webhook)', () => {
  it('returns safe defaults when system/launchConfig does not exist and switches Batch 1 -> Batch 2 at seat 100', async () => {
    const admin = createInMemoryAdmin()

    const r0 = createMockReqRes({ method: 'GET' })
    await handleGetLaunchConfig(r0.req, r0.res, { db: admin.db })
    expect(r0.res.statusCode).toBe(200)
    expect(r0.res.body).toEqual({
      lifetimeSeatsClaimed: 0,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      currentLifetimePriceIdr: 299_000,
      monthlyPromoActive: true,
      currentMonthlyPriceIdr: 29_000,
    })

    admin.seed('system/launchConfig', {
      lifetimeSeatsClaimed: 99,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      monthlyPromoActive: true,
    })
    const r99 = createMockReqRes({ method: 'GET' })
    await handleGetLaunchConfig(r99.req, r99.res, { db: admin.db })
    expect(r99.res.body).toMatchObject({
      lifetimeSeatsClaimed: 99,
      currentLifetimePriceIdr: 299_000,
      currentMonthlyPriceIdr: 29_000,
    })

    admin.seed('system/launchConfig', {
      lifetimeSeatsClaimed: 100,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      monthlyPromoActive: false,
    })
    const r100 = createMockReqRes({ method: 'GET' })
    await handleGetLaunchConfig(r100.req, r100.res, { db: admin.db })
    expect(r100.res.body).toMatchObject({
      lifetimeSeatsClaimed: 100,
      currentLifetimePriceIdr: 399_000,
      monthlyPromoActive: false,
      currentMonthlyPriceIdr: 39_000,
    })
  })

  it('verifies Mayar webhook secret across x-callback-token, Authorization Bearer, ?token=, and HMAC-SHA256', async () => {
    const admin = createInMemoryAdmin()
    admin.seed('users/u1', makeUserDoc('u1'))

    // Missing or wrong secret -> 401
    const bad = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': 'wrong' },
      body: { event: 'payment.received', data: { id: 'o0', status: 'PAID', amount: 29_000, metadata: { uid: 'u1', plan: 'pro_monthly' } } },
    })
    await handleMayarWebhook(bad.req, bad.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
    })
    expect(bad.res.statusCode).toBe(401)

    // Empty secret fails closed
    const noSecret = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': TEST_SECRET },
      body: { event: 'payment.received', data: { id: 'o0', status: 'PAID', amount: 29_000, metadata: { uid: 'u1', plan: 'pro_monthly' } } },
    })
    await handleMayarWebhook(noSecret.req, noSecret.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: '',
    })
    expect(noSecret.res.statusCode).toBe(401)

    // 1) Authorization Bearer
    const viaAuth = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${TEST_SECRET}` },
      body: {
        event: 'payment.received',
        data: { id: 'o-auth', status: 'SUCCESS', amount: 29_000, metadata: { uid: 'u1', plan: 'pro_monthly' } },
      },
    })
    await handleMayarWebhook(viaAuth.req, viaAuth.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
    })
    expect(viaAuth.res.statusCode).toBe(200)

    // 2) ?token= query param
    const viaQuery = createMockReqRes({
      method: 'POST',
      url: `/api/billing/mayar-webhook?token=${TEST_SECRET}`,
      body: {
        event: 'payment.received',
        data: { id: 'o-query', status: true, amount: 249_000, extraData: { uid: 'u1', plan: 'pro_annual' } },
      },
    })
    await handleMayarWebhook(viaQuery.req, viaQuery.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
    })
    expect(viaQuery.res.statusCode).toBe(200)

    // 3) HMAC-SHA256 signature
    const rawBody = JSON.stringify({
      event: 'payment.received',
      data: { id: 'o-hmac', status: 'SETTLED', amount: 29_000, custom_field: { ref: 'u1', plan: 'pro_monthly' } },
    })
    const sig = createHmac('sha256', TEST_SECRET).update(rawBody).digest('hex')
    const viaHmac = createMockReqRes({
      method: 'POST',
      headers: { 'x-mayar-signature': `sha256=${sig}` },
      rawBody,
      body: JSON.parse(rawBody),
    })
    await handleMayarWebhook(viaHmac.req, viaHmac.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
    })
    expect(viaHmac.res.statusCode).toBe(200)
  })

  it('resolves uid via customerEmail fallback, updates proExpiresAt, syncs inheritedPro to partner, and keeps billing nested', async () => {
    const admin = createInMemoryAdmin()
    const now = 1_765_000_000_000
    admin.emails.set('wahyu@example.com', { uid: 'u1', email: 'wahyu@example.com' })
    admin.seed(
      'users/u1',
      makeUserDoc('u1', {
        email: 'wahyu@example.com',
        couple: { coupleId: 'c1', partnerUid: 'u2', partnerName: 'Dini', inheritedPro: false },
      }),
    )
    admin.seed(
      'users/u2',
      makeUserDoc('u2', {
        couple: { coupleId: 'c1', partnerUid: 'u1', partnerName: 'Wahyu', inheritedPro: false },
      }),
    )

    const { req, res } = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': TEST_SECRET },
      body: {
        event: 'payment.received',
        data: {
          id: 'ord-annual-1',
          status: 'PAID',
          amount: 249_000,
          customerEmail: 'wahyu@example.com',
        },
      },
    })
    await handleMayarWebhook(req, res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
      now: () => now,
    })
    expect(res.statusCode).toBe(200)
    const expectedExp = now + 365 * 86_400_000
    expect(res.body).toEqual({
      ok: true,
      uid: 'u1',
      plan: 'pro_annual',
      proExpiresAt: expectedExp,
    })

    const u1 = admin.getData('users/u1')!
    const u2 = admin.getData('users/u2')!
    for (const k of Object.keys(u1)) expect(ALLOWED_USER_KEYS.has(k)).toBe(true)
    expect(u1.billing).toMatchObject({
      plan: 'pro_annual',
      status: 'active',
      proExpiresAt: expectedExp,
      lastOrderId: 'ord-annual-1',
    })
    expect(u2.couple).toMatchObject({
      inheritedPro: true,
      inheritedProExpiresAt: expectedExp,
    })
  })

  it('enforces idempotency, Batch 1 -> Batch 2 switch at seat 100, and 200-seat Founding Lifetime cap (409 on 201st)', async () => {
    const admin = createInMemoryAdmin()
    const now = 1_765_000_000_000
    admin.seed('system/launchConfig', {
      lifetimeSeatsClaimed: 99,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      monthlyPromoActive: true,
    })
    admin.seed('users/u100', makeUserDoc('u100'))
    admin.seed('users/u200', makeUserDoc('u200'))
    admin.seed('users/u201', makeUserDoc('u201'))

    // 100th seat succeeds and switches launchConfig to Batch 2 price (399_000)
    const r100 = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': TEST_SECRET },
      body: {
        event: 'payment.received',
        data: { id: 'ord-100', status: 'PAID', amount: 299_000, metadata: { uid: 'u100', plan: 'pro_lifetime' } },
      },
    })
    await handleMayarWebhook(r100.req, r100.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
      now: () => now,
    })
    expect(r100.res.statusCode).toBe(200)
    expect(r100.res.body).toMatchObject({ ok: true, lifetimeSeatNumber: 100, proExpiresAt: null })
    expect(admin.getData('system/launchConfig')).toMatchObject({
      lifetimeSeatsClaimed: 100,
      currentLifetimePriceIdr: 399_000,
    })

    // Duplicate ord-100 is idempotent (still 100 seats)
    const dup100 = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': TEST_SECRET },
      body: {
        event: 'payment.received',
        data: { id: 'ord-100', status: 'PAID', amount: 299_000, metadata: { uid: 'u100', plan: 'pro_lifetime' } },
      },
    })
    await handleMayarWebhook(dup100.req, dup100.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
      now: () => now,
    })
    expect(dup100.res.statusCode).toBe(200)
    expect(dup100.res.body).toMatchObject({ ok: true, idempotent: true, lifetimeSeatNumber: 100 })
    expect(admin.getData('system/launchConfig')?.lifetimeSeatsClaimed).toBe(100)

    // Advance to 199 -> 200th succeeds, 201st returns 409
    admin.seed('system/launchConfig', {
      lifetimeSeatsClaimed: 199,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      monthlyPromoActive: true,
    })

    const r200 = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': TEST_SECRET },
      body: {
        event: 'payment.received',
        data: { id: 'ord-200', status: 'PAID', amount: 399_000, metadata: { uid: 'u200', plan: 'pro_lifetime' } },
      },
    })
    await handleMayarWebhook(r200.req, r200.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
      now: () => now,
    })
    expect(r200.res.statusCode).toBe(200)
    expect(r200.res.body).toMatchObject({ lifetimeSeatNumber: 200 })

    const r201 = createMockReqRes({
      method: 'POST',
      headers: { 'x-callback-token': TEST_SECRET },
      body: {
        event: 'payment.received',
        data: { id: 'ord-201', status: 'PAID', amount: 399_000, metadata: { uid: 'u201', plan: 'pro_lifetime' } },
      },
    })
    await handleMayarWebhook(r201.req, r201.res, {
      db: admin.db,
      auth: admin.auth,
      webhookSecret: TEST_SECRET,
      now: () => now,
    })
    expect(r201.res.statusCode).toBe(409)
    expect(admin.getData('users/u201')?.billing).toBeUndefined()
  })
})
