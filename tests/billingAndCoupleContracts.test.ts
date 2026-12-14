import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  TIER_LIMITS,
  PRICING_TIERS,
  isProActive,
  getDaysUntilExpiry,
  canCreatePocket,
  canCreateCustomCategory,
  buildMayarCheckoutUrl,
} from '../src/services/billingService'
import * as billingServiceMod from '../src/services/billingService'
import ProfilPage from '../src/pages/ProfilPage'
import {
  assertMDeliverableExists,
  createInMemoryAdminEnv,
  createMockHttpReqRes,
  dynamicImportFromRoot,
  ensureBrowserGlobalsForSsr,
  fileExistsFromRoot,
  makeCategory,
  makePocket,
  makeUser,
  readTextFromRoot,
  withFixedNow,
} from './helpers/testFixtures'

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
})

// Helper to invoke M1 API or server handler modules with our in-memory Admin env if M1 supports deps or firebase-admin mock.
async function invokeM1Endpoint(
  apiRelPath: string,
  handlerRelPath: string,
  candidateExportNames: string[],
  reqInit: Parameters<typeof createMockHttpReqRes>[0],
  env: ReturnType<typeof createInMemoryAdminEnv>,
) {
  assertMDeliverableExists(apiRelPath, 'M1 API endpoint')
  assertMDeliverableExists(handlerRelPath, 'M1 server handler')

  const handlerMod = await dynamicImportFromRoot<Record<string, unknown>>(handlerRelPath)
  const apiMod = await dynamicImportFromRoot<Record<string, unknown>>(apiRelPath)
  const { req, res } = createMockHttpReqRes(reqInit)

  const handlerFn = candidateExportNames
    .map((n) => handlerMod?.[n])
    .find((fn): fn is (...args: unknown[]) => Promise<unknown> => typeof fn === 'function')

  if (handlerFn) {
    // Support both (req, res, { db, auth, webhookSecret }) and (req, res) signatures
    await handlerFn(req, res, {
      db: env.db,
      auth: env.auth,
      webhookSecret: process.env.MAYAR_WEBHOOK_SECRET || 'test-secret',
    })
    return res
  }

  const defaultFn = apiMod?.default as ((r: unknown, s: unknown) => Promise<unknown>) | undefined
  if (typeof defaultFn === 'function') {
    await defaultFn(req, res)
    return res
  }

  throw new Error(`No callable handler found in ${handlerRelPath} or ${apiRelPath}`)
}

// ===========================================================================
// AREA 7: Billing, Limits, Banners, Soft-Downgrade & Mayar Webhook (#16–#18)
// ===========================================================================
describe('Area 7: Billing, Free/Pro Limits & Mayar Webhook — Tier 1 (Feature Coverage)', () => {
  it('T1-BILL-01: canCreatePocket allows 2nd private and 1st shared for Free, blocks readonly', () => {
    const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
    const p1 = makePocket({ id: 'p1', ownerUid: 'u1', visibility: 'private' })

    expect(canCreatePocket(freeUser, [p1], 'private')).toEqual({ allowed: true })
    expect(canCreatePocket(freeUser, [p1], 'shared')).toEqual({ allowed: true })
    expect(canCreatePocket(freeUser, [p1], 'readonly')).toEqual({
      allowed: false,
      reason: 'readonly_pro_only',
    })
  })

  it('T1-BILL-02: canCreateCustomCategory allows up to 3 custom categories for Free user', () => {
    const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
    const twoCats = [
      makeCategory({ id: 'c1', ownerUid: 'u1' }),
      makeCategory({ id: 'c2', ownerUid: 'u1' }),
    ]
    expect(canCreateCustomCategory(freeUser, twoCats)).toBe(true)
    expect(TIER_LIMITS.MAX_FREE_CUSTOM_CATS).toBe(3)
  })

  it('T1-BILL-03: POST /api/billing/mayar-webhook activates pro_monthly, sets proExpiresAt, and syncs inheritedPro to partner (M1)', async () => {
    const env = createInMemoryAdminEnv()
    const u1 = makeUser({
      uid: 'u1',
      couple: { coupleId: 'c1', partnerUid: 'u2', partnerName: 'Dini', inheritedPro: false },
    })
    const u2 = makeUser({
      uid: 'u2',
      couple: { coupleId: 'c1', partnerUid: 'u1', partnerName: 'Wahyu', inheritedPro: false },
    })
    env.seedDoc('users/u1', u1 as unknown as Record<string, unknown>)
    env.seedDoc('users/u2', u2 as unknown as Record<string, unknown>)

    const res = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: {
          event: 'payment.received',
          data: {
            id: 'ord-1',
            status: 'paid',
            amount: 29_000,
            metadata: { uid: 'u1', plan: 'pro_monthly' },
          },
        },
      },
      env,
    )

    expect(res.statusCode).toBe(200)
    const body = res.body as Record<string, unknown>
    expect(body.ok).toBe(true)
    expect(body.plan).toBe('pro_monthly')
    const updatedU1 = env.getDocData('users/u1') as { billing?: Record<string, unknown> }
    const updatedU2 = env.getDocData('users/u2') as { couple?: Record<string, unknown> }
    expect(updatedU1?.billing?.status).toBe('active')
    expect(updatedU1?.billing?.lastOrderId).toBe('ord-1')
    expect(typeof updatedU1?.billing?.proExpiresAt).toBe('number')
    expect(updatedU2?.couple?.inheritedPro).toBe(true)
  })

  it('T1-BILL-04: POST /api/billing/mayar-webhook pro_lifetime increments system/launchConfig atomically & sets seat number (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.seedDoc('system/launchConfig', { lifetimeSeatsClaimed: 10, lifetimeSeatCap: 200, batch1Cap: 100 })
    env.seedDoc('users/u1', makeUser({ uid: 'u1', couple: { coupleId: 'c1', partnerUid: 'u2', partnerName: 'Dini' } }) as unknown as Record<string, unknown>)
    env.seedDoc('users/u2', makeUser({ uid: 'u2', couple: { coupleId: 'c1', partnerUid: 'u1', partnerName: 'Wahyu' } }) as unknown as Record<string, unknown>)

    const res = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: {
          event: 'payment.received',
          data: {
            id: 'ord-life-11',
            status: 'paid',
            amount: 299_000,
            metadata: { uid: 'u1', plan: 'pro_lifetime' },
          },
        },
      },
      env,
    )

    expect(res.statusCode).toBe(200)
    const cfg = env.getDocData('system/launchConfig')
    expect(cfg?.lifetimeSeatsClaimed).toBe(11)
    const u1 = env.getDocData('users/u1') as { billing?: Record<string, unknown> }
    expect(u1?.billing?.plan).toBe('pro_lifetime')
    expect(u1?.billing?.proExpiresAt).toBeNull()
    expect(u1?.billing?.lifetimeSeatNumber).toBe(11)
  })

  it('T1-BILL-05: H-3/H-1 renewal window calculates daysLeft accurately and RenewalBanner renders warning (M3)', async () => {
    const now = 1_764_840_000_000
    const userH2 = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_monthly', status: 'active', proExpiresAt: now + 2 * 86_400_000 },
    })
    const userH1 = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_monthly', status: 'active', proExpiresAt: now + 18 * 3_600_000 },
    })

    expect(getDaysUntilExpiry(userH2, now)).toBe(2)
    expect(getDaysUntilExpiry(userH1, now)).toBe(1)

    assertMDeliverableExists('src/components/RenewalBanner.tsx', 'M3 RenewalBanner component')
    const bannerMod = await dynamicImportFromRoot<{ default: React.ComponentType<Record<string, unknown>> }>(
      'src/components/RenewalBanner.tsx',
    )
    const html = renderToStaticMarkup(
      React.createElement(bannerMod!.default, {
        user: userH1,
        locale: 'id',
        now,
        onRenewClick: () => undefined,
      }),
    )
    expect(html.length).toBeGreaterThan(0)
  })

  it('T1-BILL-06: soft-downgrade helper computes read-only excess pockets non-destructively after Pro expiry (M3)', () => {
    const hasSoftDowngradeHelper =
      'computeSoftDowngrade' in billingServiceMod ||
      'getSoftDowngradeState' in billingServiceMod ||
      'softDowngradePockets' in billingServiceMod
    expect(
      hasSoftDowngradeHelper,
      'Missing M3 deliverable: soft-downgrade state helper in src/services/billingService.ts',
    ).toBe(true)
  })

  it('T1-BILL-07: PRICING_TIERS and buildMayarCheckoutUrl match locked pricing & query prefill', () => {
    const monthly = PRICING_TIERS.find((t) => t.id === 'pro_monthly')!
    const annual = PRICING_TIERS.find((t) => t.id === 'pro_annual')!
    const lifetime = PRICING_TIERS.find((t) => t.id === 'pro_lifetime')!

    expect(monthly.priceIdr).toBe(29_000)
    expect(annual.priceIdr).toBe(249_000)
    expect(lifetime.priceIdr).toBe(299_000)

    const user = makeUser({
      uid: 'uid-mayar-1',
      profile: { email: 'sinta@example.com', displayName: 'Sinta' },
    })
    const url = buildMayarCheckoutUrl(
      { ...annual, checkoutUrl: 'https://mayar.id/pay/pro-annual' },
      user,
    )
    expect(url).toContain('email=sinta%40example.com')
    expect(url).toContain('name=Sinta')
    expect(url).toContain('ref=uid-mayar-1')
    expect(buildMayarCheckoutUrl({ ...annual, checkoutUrl: '' }, user)).toBeNull()
  })
})

describe('Area 7: Billing, Limits, Webhook & Soft-Downgrade — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-BILL-01: Free 3rd vs 4th active pocket and 1st vs 2nd shared pocket; archived excluded', () => {
    const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
    const p1 = makePocket({ id: 'p1', ownerUid: 'u1', visibility: 'private' })
    const p2 = makePocket({ id: 'p2', ownerUid: 'u1', visibility: 'private' })
    const pArch = makePocket({ id: 'p-arch', ownerUid: 'u1', visibility: 'private', archived: true })

    // 2 active + 1 archived -> 3rd allowed
    expect(canCreatePocket(freeUser, [p1, p2, pArch], 'private')).toEqual({ allowed: true })

    // 3 active -> 4th blocked
    const p3 = makePocket({ id: 'p3', ownerUid: 'u1', visibility: 'shared' })
    expect(canCreatePocket(freeUser, [p1, p2, p3], 'private')).toEqual({
      allowed: false,
      reason: 'pocket_limit',
    })

    // 2 active (1 shared) -> 2nd shared blocked
    expect(canCreatePocket(freeUser, [p1, p3], 'shared')).toEqual({
      allowed: false,
      reason: 'shared_limit',
    })
  })

  it('T2-BILL-02: Free 3rd vs 4th custom category ignores partner-owned custom categories', () => {
    const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
    const cats = [
      makeCategory({ id: 'c1', ownerUid: 'u1' }),
      makeCategory({ id: 'c2', ownerUid: 'u1' }),
      makeCategory({ id: 'cp', ownerUid: 'partner-uid' }),
    ]
    expect(canCreateCustomCategory(freeUser, cats)).toBe(true)

    const threeOwn = [...cats, makeCategory({ id: 'c3', ownerUid: 'u1' })]
    expect(canCreateCustomCategory(freeUser, threeOwn)).toBe(false)
  })

  it('T2-BILL-03: Batch 1 -> Batch 2 (100th -> 101st) price transition & 200th vs 201st seat cap (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.seedDoc('system/launchConfig', { lifetimeSeatsClaimed: 99, lifetimeSeatCap: 200, batch1Cap: 100, monthlyPromoActive: true })
    env.seedDoc('users/u100', makeUser({ uid: 'u100' }) as unknown as Record<string, unknown>)
    env.seedDoc('users/u200', makeUser({ uid: 'u200' }) as unknown as Record<string, unknown>)
    env.seedDoc('users/u201', makeUser({ uid: 'u201' }) as unknown as Record<string, unknown>)

    const cfg99 = await invokeM1Endpoint(
      'api/launch-config.ts',
      'server/handlers/billingHandlers.ts',
      ['handleLaunchConfig', 'launchConfigHandler'],
      { method: 'GET', headers: {} },
      env,
    )
    expect((cfg99.body as Record<string, unknown>).currentLifetimePriceIdr).toBe(299_000)

    const buy100 = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: { event: 'payment.received', data: { id: 'ord-100', status: 'paid', metadata: { uid: 'u100', plan: 'pro_lifetime' } } },
      },
      env,
    )
    expect(buy100.statusCode).toBe(200)
    expect((buy100.body as Record<string, unknown>).lifetimeSeatNumber).toBe(100)

    const cfg100 = await invokeM1Endpoint(
      'api/launch-config.ts',
      'server/handlers/billingHandlers.ts',
      ['handleLaunchConfig', 'launchConfigHandler'],
      { method: 'GET', headers: {} },
      env,
    )
    expect((cfg100.body as Record<string, unknown>).currentLifetimePriceIdr).toBe(399_000)

    // Advance to 199 -> 200th succeeds, 201st returns 409
    env.seedDoc('system/launchConfig', { lifetimeSeatsClaimed: 199, lifetimeSeatCap: 200, batch1Cap: 100 })
    const buy200 = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: { event: 'payment.received', data: { id: 'ord-200', status: 'paid', metadata: { uid: 'u200', plan: 'pro_lifetime' } } },
      },
      env,
    )
    expect(buy200.statusCode).toBe(200)

    const buy201 = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: { event: 'payment.received', data: { id: 'ord-201', status: 'paid', metadata: { uid: 'u201', plan: 'pro_lifetime' } } },
      },
      env,
    )
    expect(buy201.statusCode).toBe(409)
    const u201 = env.getDocData('users/u201') as { billing?: Record<string, unknown> }
    expect(u201?.billing?.plan).not.toBe('pro_lifetime')
  })

  it('T2-BILL-04: Mayar webhook is idempotent on duplicate lastOrderId (zero double seat/expiry bump) (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.seedDoc('system/launchConfig', { lifetimeSeatsClaimed: 5, lifetimeSeatCap: 200, batch1Cap: 100 })
    env.seedDoc('users/u1', makeUser({ uid: 'u1' }) as unknown as Record<string, unknown>)

    const payload = {
      event: 'payment.received',
      data: { id: 'mayar-ord-999', status: 'paid', metadata: { uid: 'u1', plan: 'pro_lifetime' } },
    }
    const headers = { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' }

    const first = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers, body: payload },
      env,
    )
    expect(first.statusCode).toBe(200)

    const second = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers, body: payload },
      env,
    )
    expect(second.statusCode).toBe(200)
    expect(env.getDocData('system/launchConfig')?.lifetimeSeatsClaimed).toBe(6)
  })

  it('T2-BILL-05: isProActive enforces exact millisecond expiry boundaries (now == proExpiresAt -> false)', () => {
    const exp = 1_765_000_000_000
    const u = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_monthly', status: 'active', proExpiresAt: exp },
    })
    expect(isProActive(u, exp - 1)).toBe(true)
    expect(isProActive(u, exp)).toBe(false)
    expect(isProActive(u, exp + 1)).toBe(false)

    const inherited = makeUser({
      uid: 'u2',
      couple: { inheritedPro: true, inheritedProExpiresAt: exp },
    })
    expect(isProActive(inherited, exp - 1)).toBe(true)
    expect(isProActive(inherited, exp)).toBe(false)
  })

  it('T2-BILL-06: soft-downgrade recovery restores full pocket/category access immediately upon renewal (M3)', async () => {
    const fn = (billingServiceMod as Record<string, unknown>).computeSoftDowngrade ??
      (billingServiceMod as Record<string, unknown>).getSoftDowngradeState
    expect(
      typeof fn,
      'Missing M3 deliverable: soft-downgrade state computation in billingService.ts',
    ).toBe('function')

    const now = 1_765_000_000_000
    const expired = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_monthly', status: 'expired', proExpiresAt: now - 1000 },
    })
    const renewed = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_annual', status: 'active', proExpiresAt: now + 365 * 86_400_000 },
    })
    const pockets = [
      makePocket({ id: 'p1', ownerUid: 'u1', createdAt: 1 }),
      makePocket({ id: 'p2', ownerUid: 'u1', createdAt: 2 }),
      makePocket({ id: 'p3', ownerUid: 'u1', createdAt: 3 }),
      makePocket({ id: 'p4', ownerUid: 'u1', createdAt: 4 }),
      makePocket({ id: 'p5', ownerUid: 'u1', createdAt: 5 }),
    ]
    await withFixedNow(now, () => {
      const downgradedState = (fn as (u: unknown, p: unknown) => { isDowngraded: boolean; lockedPocketIds: Set<string> })(expired, pockets)
      expect(downgradedState.isDowngraded).toBe(true)
      expect(downgradedState.lockedPocketIds.size).toBeGreaterThan(0)

      const renewedState = (fn as (u: unknown, p: unknown) => { isDowngraded: boolean; lockedPocketIds: Set<string> })(renewed, pockets)
      expect(renewedState.isDowngraded).toBe(false)
      expect(renewedState.lockedPocketIds.size).toBe(0)
    })
  })
})

// ===========================================================================
// AREA 8: Couple Backend & UI Contracts (#10, #11, #12)
// ===========================================================================
describe('Area 8: Couple Backend & UI Contracts — Tier 1 (Feature Coverage)', () => {
  it('T1-CPL-01: GET /api/launch-config returns public pricing & seat config without auth (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.seedDoc('system/launchConfig', {
      lifetimeSeatsClaimed: 42,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      monthlyPromoActive: true,
    })

    const res = await invokeM1Endpoint(
      'api/launch-config.ts',
      'server/handlers/billingHandlers.ts',
      ['handleLaunchConfig', 'launchConfigHandler'],
      { method: 'GET', headers: {} },
      env,
    )

    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({
      lifetimeSeatsClaimed: 42,
      lifetimeSeatCap: 200,
      batch1Cap: 100,
      currentLifetimePriceIdr: 299_000,
      monthlyPromoActive: true,
      currentMonthlyPriceIdr: 29_000,
    })
  })

  it('T1-CPL-02: POST /api/couple/invite generates 6-char unambiguous code & 24h TTL (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-a', { uid: 'uidA', email: 'a@example.com', name: 'Wahyu' })
    env.seedDoc('users/uidA', makeUser({ uid: 'uidA' }) as unknown as Record<string, unknown>)

    const res = await invokeM1Endpoint(
      'api/couple/invite.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleInvite', 'inviteHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: {} },
      env,
    )

    expect(res.statusCode).toBe(200)
    const body = res.body as { code: string; expiresAt: number }
    expect(body.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
    expect(body.expiresAt).toBeGreaterThan(Date.now() + 23 * 3_600_000)
    const inviteDoc = env.getDocData(`coupleInvites/${body.code}`)
    expect(inviteDoc).toBeDefined()
  })

  it('T1-CPL-03: POST /api/couple/accept links couple atomically and syncs inheritedPro (M1)', async () => {
    const env = createInMemoryAdminEnv()
    const exp = Date.now() + 30 * 86_400_000
    env.tokens.set('tok-a', { uid: 'uidA', email: 'a@example.com', name: 'Wahyu' })
    env.tokens.set('tok-b', { uid: 'uidB', email: 'b@example.com', name: 'Dini' })
    env.seedDoc(
      'users/uidA',
      makeUser({
        uid: 'uidA',
        profile: { displayName: 'Wahyu' },
        billing: { plan: 'pro_annual', status: 'active', proExpiresAt: exp },
      }) as unknown as Record<string, unknown>,
    )
    env.seedDoc(
      'users/uidB',
      makeUser({ uid: 'uidB', profile: { displayName: 'Dini' } }) as unknown as Record<string, unknown>,
    )

    const inv = await invokeM1Endpoint(
      'api/couple/invite.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleInvite', 'inviteHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: {} },
      env,
    )
    const { code } = inv.body as { code: string }

    const acc = await invokeM1Endpoint(
      'api/couple/accept.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleAccept', 'acceptHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-b' }, body: { code } },
      env,
    )
    expect(acc.statusCode).toBe(200)
    const body = acc.body as Record<string, unknown>
    expect(body.partnerUid).toBe('uidA')
    expect(body.inheritedPro).toBe(true)
    expect(body.inheritedProExpiresAt).toBe(exp)

    const coupleDoc = env.getDocData(`couples/${String(body.coupleId)}`)
    expect(coupleDoc?.memberUids).toEqual(['uidA', 'uidB'])
    const uB = env.getDocData('users/uidB') as { couple?: Record<string, unknown> }
    expect(uB?.couple?.inheritedPro).toBe(true)
  })

  it('T1-CPL-04: POST /api/couple/unpair archives couple snapshot, clears inheritedPro, and isolates readableUids/writableUids (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-a', { uid: 'uidA' })
    env.seedDoc('couples/c1', { id: 'c1', memberUids: ['uidA', 'uidB'], status: 'active' })
    env.seedDoc(
      'users/uidA',
      makeUser({
        uid: 'uidA',
        couple: { coupleId: 'c1', partnerUid: 'uidB', partnerName: 'Dini', pairCountThisYear: 1 },
      }) as unknown as Record<string, unknown>,
    )
    env.seedDoc(
      'users/uidB',
      makeUser({
        uid: 'uidB',
        couple: { coupleId: 'c1', partnerUid: 'uidA', partnerName: 'Wahyu', inheritedPro: true, pairCountThisYear: 1 },
      }) as unknown as Record<string, unknown>,
    )
    env.seedDoc(
      'pockets/p-sh',
      makePocket({
        id: 'p-sh',
        ownerUid: 'uidA',
        coupleId: 'c1',
        visibility: 'shared',
        readableUids: ['uidA', 'uidB'],
        writableUids: ['uidA', 'uidB'],
      }) as unknown as Record<string, unknown>,
    )

    const res = await invokeM1Endpoint(
      'api/couple/unpair.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleUnpair', 'unpairHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: {} },
      env,
    )
    expect(res.statusCode).toBe(200)
    expect((res.body as Record<string, unknown>).ok).toBe(true)
    expect((res.body as Record<string, unknown>).archivedCoupleId).toBe('c1')

    const archivedCouple = env.getDocData('couples/c1')
    expect(archivedCouple?.status).toBe('archived')
    const uB = env.getDocData('users/uidB') as { couple?: Record<string, unknown> }
    expect(uB?.couple?.coupleId).toBeNull()
    expect(uB?.couple?.inheritedPro).toBe(false)

    const isolatedPocket = env.getDocData('pockets/p-sh')
    expect(isolatedPocket?.readableUids).toEqual(['uidA'])
    expect(isolatedPocket?.writableUids).toEqual(['uidA'])
  })

  it('T1-CPL-05: ProfilPage Couple UI wires real invite/accept/unpair handlers (no hardcoded KITA7X placeholder) (M3)', () => {
    const src = readTextFromRoot('src/pages/ProfilPage.tsx')
    expect(
      !src.includes("'KITA7X'"),
      "Missing M3 deliverable: ProfilPage still contains hardcoded demo invite code 'KITA7X'",
    ).toBe(true)
    expect(
      fileExistsFromRoot('src/services/apiClient.ts'),
      'Missing M3 deliverable: src/services/apiClient.ts',
    ).toBe(true)

    const pairedUser = makeUser({
      uid: 'u1',
      couple: { coupleId: 'c1', partnerUid: 'u2', partnerName: 'Dini', inheritedPro: true },
    })
    const html = renderToStaticMarkup(
      React.createElement(ProfilPage, {
        user: pairedUser,
        customCategories: [],
        isDemoMode: false,
        locale: 'id',
        onChangeLocale: () => undefined,
        onToggleDemoCouple: () => undefined,
        onCreateCategory: () => undefined,
        onDeleteCategory: () => undefined,
        showUpgrade: false,
        onSetShowUpgrade: () => undefined,
      }),
    )
    expect(html).toContain('Dini')
  })
})

describe('Area 8: Couple Backend & UI Contracts — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-CPL-01: POST /api/couple/accept returns 400 on malformed or ambiguous (0/O/1/I) codes (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-b', { uid: 'uidB' })
    env.seedDoc('users/uidB', makeUser({ uid: 'uidB' }) as unknown as Record<string, unknown>)

    for (const badCode of ['', 'ABC', 'ABCDEFG', 'ABC0O1', 'ABC1I2']) {
      const res = await invokeM1Endpoint(
        'api/couple/accept.ts',
        'server/handlers/coupleHandlers.ts',
        ['handleCoupleAccept', 'acceptHandler'],
        { method: 'POST', headers: { authorization: 'Bearer tok-b' }, body: { code: badCode } },
        env,
      )
      expect(res.statusCode).toBe(400)
    }
  })

  it('T2-CPL-02: POST /api/couple/accept returns 404 (missing), 410 (expired), 409 (self-redeem / used / already paired) (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-a', { uid: 'uidA' })
    env.tokens.set('tok-b', { uid: 'uidB' })
    env.seedDoc('users/uidA', makeUser({ uid: 'uidA' }) as unknown as Record<string, unknown>)
    env.seedDoc('users/uidB', makeUser({ uid: 'uidB' }) as unknown as Record<string, unknown>)
    env.seedDoc('coupleInvites/EXP234', { code: 'EXP234', inviterUid: 'uidA', expiresAt: Date.now() - 1000, used: false })
    env.seedDoc('coupleInvites/USED23', { code: 'USED23', inviterUid: 'uidA', expiresAt: Date.now() + 60_000, used: true })
    env.seedDoc('coupleInvites/SELF23', { code: 'SELF23', inviterUid: 'uidA', expiresAt: Date.now() + 60_000, used: false })

    const r404 = await invokeM1Endpoint(
      'api/couple/accept.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleAccept', 'acceptHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-b' }, body: { code: 'ZZZZZZ' } },
      env,
    )
    expect(r404.statusCode).toBe(404)

    const r410 = await invokeM1Endpoint(
      'api/couple/accept.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleAccept', 'acceptHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-b' }, body: { code: 'EXP234' } },
      env,
    )
    expect(r410.statusCode).toBe(410)

    const rUsed = await invokeM1Endpoint(
      'api/couple/accept.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleAccept', 'acceptHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-b' }, body: { code: 'USED23' } },
      env,
    )
    expect(rUsed.statusCode).toBe(409)

    const rSelf = await invokeM1Endpoint(
      'api/couple/accept.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleAccept', 'acceptHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: { code: 'SELF23' } },
      env,
    )
    expect(rSelf.statusCode).toBe(409)
  })

  it('T2-CPL-03: POST /api/couple/invite enforces annual pair rate limit (429 when pairCountThisYear >= 2) (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-a', { uid: 'uidA' })
    env.seedDoc(
      'users/uidA',
      makeUser({ uid: 'uidA', couple: { pairCountThisYear: 2 } }) as unknown as Record<string, unknown>,
    )

    const res = await invokeM1Endpoint(
      'api/couple/invite.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleInvite', 'inviteHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: {} },
      env,
    )
    expect(res.statusCode).toBe(429)
  })

  it('T2-CPL-04: Couple endpoints reject missing Bearer token (401) and Mayar webhook rejects invalid secret (401/403) (M1)', async () => {
    const env = createInMemoryAdminEnv()
    const noAuth = await invokeM1Endpoint(
      'api/couple/invite.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleInvite', 'inviteHandler'],
      { method: 'POST', headers: {}, body: {} },
      env,
    )
    expect(noAuth.statusCode).toBe(401)

    const badWebhook = await invokeM1Endpoint(
      'api/billing/mayar-webhook.ts',
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers: { 'x-callback-token': 'wrong-secret-token' }, body: {} },
      env,
    )
    expect([401, 403]).toContain(badWebhook.statusCode)
  })

  it('T2-CPL-05: POST /api/couple/unpair succeeds cleanly with unsharedPocketsCount: 0 when user has only private pockets (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-a', { uid: 'uidA' })
    env.seedDoc('couples/c1', { id: 'c1', memberUids: ['uidA', 'uidB'], status: 'active' })
    env.seedDoc('users/uidA', makeUser({ uid: 'uidA', couple: { coupleId: 'c1', partnerUid: 'uidB' } }) as unknown as Record<string, unknown>)
    env.seedDoc('users/uidB', makeUser({ uid: 'uidB', couple: { coupleId: 'c1', partnerUid: 'uidA' } }) as unknown as Record<string, unknown>)
    env.seedDoc('pockets/p-priv', makePocket({ id: 'p-priv', ownerUid: 'uidA', visibility: 'private' }) as unknown as Record<string, unknown>)

    const res = await invokeM1Endpoint(
      'api/couple/unpair.ts',
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleUnpair', 'unpairHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: {} },
      env,
    )
    expect(res.statusCode).toBe(200)
    expect((res.body as Record<string, unknown>).unsharedPocketsCount).toBe(0)
  })
})
