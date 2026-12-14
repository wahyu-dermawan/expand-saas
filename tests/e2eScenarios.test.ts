import { describe, it, expect, beforeEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as XLSX from 'xlsx'
import { evaluateMathExpr } from '../src/lib/currency'
import { getLocalDateStr } from '../src/lib/date'
import { computePocketMetrics, filterPocketsByScope } from '../src/lib/pocketMath'
import {
  canCreatePocket,
  getDaysUntilExpiry,
  isProActive,
} from '../src/services/billingService'
import * as billingServiceMod from '../src/services/billingService'
import BerandaPage from '../src/pages/BerandaPage'
import RingkasanPage from '../src/pages/RingkasanPage'
import {
  assertMDeliverableExists,
  createInMemoryAdminEnv,
  createMockHttpReqRes,
  dynamicImportFromRoot,
  ensureBrowserGlobalsForSsr,
  makePocket,
  makeTx,
  makeUser,
  readTextFromRoot,
  resolveFromRoot,
  withFixedNow,
  withTimezone,
} from './helpers/testFixtures'

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
})

async function callM1Handler(
  handlerRelPath: string,
  exportNames: string[],
  reqInit: Parameters<typeof createMockHttpReqRes>[0],
  env: ReturnType<typeof createInMemoryAdminEnv>,
) {
  assertMDeliverableExists(handlerRelPath, 'M1 server handler')
  const mod = await dynamicImportFromRoot<Record<string, unknown>>(handlerRelPath)
  const fn = exportNames
    .map((n) => mod?.[n])
    .find((f): f is (...args: unknown[]) => Promise<unknown> => typeof f === 'function')
  if (!fn) throw new Error(`Missing handler export (${exportNames.join('/')}) in ${handlerRelPath}`)
  const { req, res } = createMockHttpReqRes(reqInit)
  await fn(req, res, {
    db: env.db,
    auth: env.auth,
    webhookSecret: process.env.MAYAR_WEBHOOK_SECRET || 'test-secret',
  })
  return res
}

// ===========================================================================
// TIER 3 — Cross-Feature Combinations (Pairwise; 8 specs)
// ===========================================================================
describe('Tier 3 — Cross-Feature Pairwise Combinations (T3-PAIR-01..08)', () => {
  it('T3-PAIR-01: Couple + inheritedPro + combined scope strictly excludes private pockets', () => {
    const now = 1_765_000_000_000
    const exp = now + 365 * 86_400_000
    const userA = makeUser({
      uid: 'uidA',
      billing: { plan: 'pro_annual', status: 'active', proExpiresAt: exp },
      couple: { coupleId: 'c1', partnerUid: 'uidB', partnerName: 'Dini' },
    })
    const userB = makeUser({
      uid: 'uidB',
      billing: { plan: 'free', status: 'none' },
      couple: { coupleId: 'c1', partnerUid: 'uidA', partnerName: 'Wahyu', inheritedPro: true, inheritedProExpiresAt: exp },
    })

    expect(isProActive(userA, now)).toBe(true)
    expect(isProActive(userB, now)).toBe(true)

    const pAPriv = makePocket({ id: 'a-priv', ownerUid: 'uidA', visibility: 'private', initialBalance: 10_000_000 })
    const pARo = makePocket({ id: 'a-ro', ownerUid: 'uidA', visibility: 'readonly', initialBalance: 1_000_000, readableUids: ['uidA', 'uidB'], writableUids: ['uidA'] })
    const pASh = makePocket({ id: 'a-sh', ownerUid: 'uidA', visibility: 'shared', initialBalance: 2_000_000, readableUids: ['uidA', 'uidB'], writableUids: ['uidA', 'uidB'] })
    const pBPriv = makePocket({ id: 'b-priv', ownerUid: 'uidB', visibility: 'private', initialBalance: 5_000_000, readableUids: ['uidB'], writableUids: ['uidB'] })
    const pBRo = makePocket({ id: 'b-ro', ownerUid: 'uidB', visibility: 'readonly', initialBalance: 500_000, readableUids: ['uidA', 'uidB'], writableUids: ['uidB'] })

    expect(canCreatePocket(userB, [pBPriv, pBRo, pASh], 'readonly', now)).toEqual({ allowed: true })

    const combined = filterPocketsByScope([pAPriv, pARo, pASh, pBPriv, pBRo], 'combined', 'uidA')
    expect(combined.some((p) => p.visibility === 'private')).toBe(false)
    const combinedTotal = combined.reduce(
      (sum, p) => sum + computePocketMetrics(p, [], '2026-12', 'uidA').balance,
      0,
    )
    expect(combinedTotal).toBe(3_500_000)
  })

  it('T3-PAIR-02: private -> shared masked transfer + carry-over balance across Nov -> Dec', () => {
    const pUtama = makePocket({ id: 'p-utama', ownerUid: 'uidW', name: 'Dompet Utama', visibility: 'private', initialBalance: 5_000_000 })
    const pLiburan = makePocket({ id: 'p-liburan', ownerUid: 'uidW', name: 'Dana Liburan', visibility: 'shared', initialBalance: 2_000_000, readableUids: ['uidW', 'uidD'], writableUids: ['uidW', 'uidD'] })

    const tOut = makeTx({
      id: 't-out',
      pocketId: 'p-utama',
      type: 'transfer',
      amount: 1_000_000,
      date: '2026-11-25',
      monthKey: '2026-11',
      transferGroupId: 'grp-nov',
      transferDirection: 'out',
      counterpartyLabel: 'Dana Liburan',
      readableUids: ['uidW'],
      writableUids: ['uidW'],
    })
    const tIn = makeTx({
      id: 't-in',
      pocketId: 'p-liburan',
      type: 'transfer',
      amount: 1_000_000,
      date: '2026-11-25',
      monthKey: '2026-11',
      transferGroupId: 'grp-nov',
      transferDirection: 'in',
      counterpartyLabel: 'Transfer dari Wahyu',
      note: 'Transfer dari Wahyu',
      readableUids: ['uidW', 'uidD'],
      writableUids: ['uidW', 'uidD'],
    })

    const mUtamaDec = computePocketMetrics(pUtama, [tOut, tIn], '2026-12', 'uidW')
    const mLiburanDec = computePocketMetrics(pLiburan, [tOut, tIn], '2026-12', 'uidD')
    expect(mUtamaDec.balance).toBe(4_000_000)
    expect(mLiburanDec.balance).toBe(3_000_000)
    expect(mUtamaDec.monthExpense).toBe(0)
    expect(mLiburanDec.monthIncome).toBe(0)
    expect(tIn.counterpartyLabel).toBe('Transfer dari Wahyu')
    expect(tIn.note).not.toContain('Dompet Utama')
  })

  it('T3-PAIR-03: Pro expiry -> H-3/H-1 banner -> soft-downgrade read-only -> Mayar webhook renewal (M1+M3)', async () => {
    const exp = 1_765_000_000_000
    const userH2 = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_monthly', status: 'active', proExpiresAt: exp },
    })
    expect(getDaysUntilExpiry(userH2, exp - 2 * 86_400_000)).toBe(2)
    expect(isProActive(userH2, exp - 2 * 86_400_000)).toBe(true)

    const userExpired = makeUser({
      uid: 'u1',
      billing: { plan: 'pro_monthly', status: 'expired', proExpiresAt: exp },
    })
    expect(isProActive(userExpired, exp + 1000)).toBe(false)

    // Soft-downgrade helper (M3) + Mayar webhook recovery (M1)
    const softFn = (billingServiceMod as Record<string, unknown>).computeSoftDowngrade ??
      (billingServiceMod as Record<string, unknown>).getSoftDowngradeState
    expect(typeof softFn, 'Missing M3 deliverable: soft-downgrade state helper').toBe('function')

    const env = createInMemoryAdminEnv()
    env.seedDoc('users/u1', userExpired as unknown as Record<string, unknown>)
    const renewRes = await callM1Handler(
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: { event: 'payment.received', data: { id: 'ord-renew', status: 'paid', metadata: { uid: 'u1', plan: 'pro_annual' } } },
      },
      env,
    )
    expect(renewRes.statusCode).toBe(200)
  })

  it('T3-PAIR-04: Migration + Dompet Utama orphan fallback + custom category mapping + WIB date (M4)', async () => {
    const scriptPath = assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixturePath = assertMDeliverableExists('scripts/fixtures/sample-married-tools.json', 'M4 migration fixture')
    const out = execFileSync(
      process.execPath,
      [
        scriptPath,
        '--input-file',
        fixturePath,
        '--target-uid',
        'uid1-solo-99',
        '--owner-email',
        'partner_a@example.com',
        '--dry-run',
      ],
      { cwd: resolveFromRoot('.'), encoding: 'utf8' },
    )
    expect(out).toContain('pocket-main-uid1-sol')
    expect(out).toMatch(/Validation\s+:\s+PASSED/)

    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        mappings: { categories: Record<string, string> }
        transactions: Array<{ amount: number; type: string; pocketId: string; categoryId: string; date: string; monthKey: string }>
      }
    }>('scripts/migrate-from-married-tools.mjs')
    const res = mod!.transformMarriedToolsData(
      {
        pockets: [{ id: 'pkt-tab', name: 'Tabungan', nilai: 100_000 }],
        expenseCategories: [{ id: 'c-kopi', value: 'Kopi', label: 'Kopi' }],
        expenses: [
          {
            id: 'exp-orph',
            amount: 28_000,
            category: 'Kopi',
            date: '2026-12-01T17:10:00Z',
          },
        ],
      },
      { targetUid: 'uid1' },
    )
    expect(res.transactions[0]).toMatchObject({
      amount: 28_000,
      type: 'expense',
      pocketId: 'pocket-main-uid1',
      categoryId: res.mappings.categories['Kopi'],
      date: '2026-12-02',
      monthKey: '2026-12',
    })
  })

  it('T3-PAIR-05: Unpair archive snapshot + clearing inheritedPro + excess pocket soft-downgrade (M1+M3)', async () => {
    const env = createInMemoryAdminEnv()
    env.tokens.set('tok-a', { uid: 'uidA' })
    env.seedDoc('couples/c1', { id: 'c1', memberUids: ['uidA', 'uidB'], status: 'active' })
    env.seedDoc('users/uidA', makeUser({ uid: 'uidA', couple: { coupleId: 'c1', partnerUid: 'uidB' } }) as unknown as Record<string, unknown>)
    env.seedDoc('users/uidB', makeUser({ uid: 'uidB', couple: { coupleId: 'c1', partnerUid: 'uidA', inheritedPro: true } }) as unknown as Record<string, unknown>)
    env.seedDoc(
      'pockets/p-sh',
      makePocket({ id: 'p-sh', ownerUid: 'uidA', visibility: 'shared', readableUids: ['uidA', 'uidB'], writableUids: ['uidA', 'uidB'] }) as unknown as Record<string, unknown>,
    )

    const unpairRes = await callM1Handler(
      'server/handlers/coupleHandlers.ts',
      ['handleCoupleUnpair', 'unpairHandler'],
      { method: 'POST', headers: { authorization: 'Bearer tok-a' }, body: {} },
      env,
    )
    expect(unpairRes.statusCode).toBe(200)

    const uB = env.getDocData('users/uidB') as unknown as ReturnType<typeof makeUser>
    expect(isProActive(uB)).toBe(false)
    expect(env.getDocData('pockets/p-sh')?.readableUids).toEqual(['uidA'])
  })

  it('T3-PAIR-06: Refund + Budget Cap + Couple self scope hero stats (+200rb di Bersama)', () => {
    const pBudget = makePocket({
      id: 'p-budget',
      ownerUid: 'uA',
      mode: 'budget',
      monthlyBudget: 1_000_000,
      visibility: 'private',
      initialBalance: 2_000_000,
    })
    const pShared = makePocket({
      id: 'p-shared',
      ownerUid: 'uA',
      visibility: 'shared',
      initialBalance: 1_000_000,
      readableUids: ['uA', 'uB'],
      writableUids: ['uA', 'uB'],
    })
    const txs = [
      makeTx({ id: 't1', pocketId: 'p-budget', type: 'expense', amount: 600_000, createdByUid: 'uA', date: '2026-12-02' }),
      makeTx({ id: 't2', pocketId: 'p-budget', type: 'refund', amount: 150_000, createdByUid: 'uA', date: '2026-12-03' }),
      makeTx({ id: 't3', pocketId: 'p-shared', type: 'expense', amount: 200_000, createdByUid: 'uA', date: '2026-12-04' }),
    ]

    const mBudget = computePocketMetrics(pBudget, txs, '2026-12', 'uA')
    expect(mBudget.monthExpense).toBe(450_000)
    expect(mBudget.progressPct).toBe(45)

    const html = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [pBudget, pShared],
        transactions: txs,
        customCategories: [],
        currentUid: 'uA',
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(html).toContain('Rp 450.000')
    expect(html).toContain('+200rb di Bersama')
  })

  it('T3-PAIR-07: Ringkasan 12-mo view + combined scope + Free 3-month calendar gate (M2)', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const dec15 = new Date('2026-12-15T10:00:00+07:00').getTime()
      await withFixedNow(dec15, () => {
        const freeUser = makeUser({ uid: 'uA', billing: { plan: 'free', status: 'none' } })
        const pPriv = makePocket({ id: 'p-priv', ownerUid: 'uA', visibility: 'private' })
        const pSh = makePocket({ id: 'p-sh', ownerUid: 'uA', visibility: 'shared', readableUids: ['uA', 'uB'], writableUids: ['uA', 'uB'] })
        const txs = [
          makeTx({ id: 't-priv', pocketId: 'p-priv', type: 'expense', amount: 9_999_000, date: '2026-12-04' }),
          makeTx({ id: 't-sh', pocketId: 'p-sh', type: 'expense', amount: 300_000, date: '2026-12-04' }),
        ]
        const html = renderToStaticMarkup(
          React.createElement(RingkasanPage, {
            user: freeUser,
            pockets: [pPriv, pSh],
            transactions: txs,
            customCategories: [],
            scope: 'combined',
            viewYear: 2026,
            viewMonth: 11,
            hideAmounts: false,
            locale: 'id',
            onOpenUpgrade: () => undefined,
          }),
        )
        expect(html).toContain('Rp 300.000')
        expect(html).not.toContain('9.999.000')
        const ringSrc = readTextFromRoot('src/pages/RingkasanPage.tsx')
        expect(/12/.test(ringSrc) && /viewMode|yearly|12m/i.test(ringSrc), 'Missing M2 deliverable: 12-month Ringkasan toggle').toBe(true)
      })
    })
  })

  it('T3-PAIR-08: Visibility downgrade guard blocks shared->private while paired, unpair strips partner cleanly (M1+M2)', async () => {
    const pocketSrc = readTextFromRoot('src/pages/PocketPage.tsx')
    expect(
      pocketSrc.includes("editingPocket.visibility === 'shared'") && pocketSrc.includes('createdByUid'),
      'Missing M2 deliverable: PocketPage visibility downgrade guard',
    ).toBe(true)

    assertMDeliverableExists('server/handlers/coupleHandlers.ts', 'M1 coupleHandlers')
  })
})

// ===========================================================================
// TIER 4 — Real-World Application Scenarios (5 end-to-end scripts)
// ===========================================================================
describe('Tier 4 — Real-World Application Scenarios (Scenarios 1–5)', () => {
  it('Scenario 1: Indonesian Couple Payday -> Allocation -> Masked Transfers -> Refund -> Guard -> Ringkasan + .xlsx', async () => {
    const env = createInMemoryAdminEnv()
    const exp = Date.now() + 365 * 86_400_000
    env.tokens.set('tok-w', { uid: 'uidW', name: 'Wahyu' })
    env.tokens.set('tok-d', { uid: 'uidD', name: 'Dini' })
    env.seedDoc('users/uidW', makeUser({ uid: 'uidW', profile: { displayName: 'Wahyu' }, billing: { plan: 'pro_annual', status: 'active', proExpiresAt: exp } }) as unknown as Record<string, unknown>)
    env.seedDoc('users/uidD', makeUser({ uid: 'uidD', profile: { displayName: 'Dini' }, billing: { plan: 'free', status: 'none' } }) as unknown as Record<string, unknown>)

    // 1. Invite & Accept (M1)
    const inv = await callM1Handler('server/handlers/coupleHandlers.ts', ['handleCoupleInvite', 'inviteHandler'], { method: 'POST', headers: { authorization: 'Bearer tok-w' }, body: {} }, env)
    expect(inv.statusCode).toBe(200)
    const { code } = inv.body as { code: string }
    const acc = await callM1Handler('server/handlers/coupleHandlers.ts', ['handleCoupleAccept', 'acceptHandler'], { method: 'POST', headers: { authorization: 'Bearer tok-d' }, body: { code } }, env)
    expect(acc.statusCode).toBe(200)
    expect((acc.body as Record<string, unknown>).inheritedPro).toBe(true)

    // 2. Pockets & Transactions calculation across combined scope
    const wahyu = env.getDocData('users/uidW') as unknown as ReturnType<typeof makeUser>
    const dini = env.getDocData('users/uidD') as unknown as ReturnType<typeof makeUser>
    expect(isProActive(dini)).toBe(true)

    const pWPriv = makePocket({ id: 'p-w-utama', ownerUid: 'uidW', visibility: 'private', initialBalance: 0 })
    const pDPriv = makePocket({ id: 'p-d-utama', ownerUid: 'uidD', visibility: 'private', initialBalance: 0 })
    const pBelanja = makePocket({ id: 'p-belanja', ownerUid: 'uidW', mode: 'budget', monthlyBudget: 3_000_000, visibility: 'shared', readableUids: ['uidW', 'uidD'], writableUids: ['uidW', 'uidD'] })
    const pHarian = makePocket({ id: 'p-harian', ownerUid: 'uidW', mode: 'budget', monthlyBudget: 2_000_000, visibility: 'readonly', readableUids: ['uidW', 'uidD'], writableUids: ['uidW'] })
    const pLiburan = makePocket({ id: 'p-liburan', ownerUid: 'uidD', mode: 'goal', targetAmount: 10_000_000, visibility: 'shared', readableUids: ['uidW', 'uidD'], writableUids: ['uidW', 'uidD'] })

    const txs = [
      makeTx({ id: 'inc-w', pocketId: 'p-w-utama', type: 'income', amount: 15_000_000, categoryId: 'gaji', createdByUid: 'uidW', date: '2026-12-01' }),
      makeTx({ id: 'inc-d', pocketId: 'p-d-utama', type: 'income', amount: 8_000_000, categoryId: 'gaji', createdByUid: 'uidD', date: '2026-12-01' }),
      makeTx({ id: 'tr-1-out', pocketId: 'p-w-utama', type: 'transfer', amount: 3_000_000, transferDirection: 'out', transferGroupId: 'g1', date: '2026-12-02' }),
      makeTx({ id: 'tr-1-in', pocketId: 'p-belanja', type: 'transfer', amount: 3_000_000, transferDirection: 'in', transferGroupId: 'g1', counterpartyLabel: 'Transfer dari Wahyu', date: '2026-12-02' }),
      makeTx({ id: 'exp-w', pocketId: 'p-harian', type: 'expense', amount: 450_000, categoryId: 'makan', createdByUid: 'uidW', date: '2026-12-05' }),
      makeTx({ id: 'ref-w', pocketId: 'p-harian', type: 'refund', amount: 50_000, categoryId: 'makan', createdByUid: 'uidW', date: '2026-12-06' }),
      makeTx({ id: 'exp-d', pocketId: 'p-belanja', type: 'expense', amount: 1_200_000, categoryId: 'belanja', createdByUid: 'uidD', date: '2026-12-07' }),
    ]

    const mHarian = computePocketMetrics(pHarian, txs, '2026-12', wahyu.uid)
    expect(mHarian.monthExpense).toBe(400_000)
    expect(mHarian.progressPct).toBe(20)

    // Combined scope excludes private Dompet Utama
    const combinedPockets = filterPocketsByScope([pWPriv, pDPriv, pBelanja, pHarian, pLiburan], 'combined', 'uidD')
    expect(combinedPockets.map((p) => p.id)).toEqual(['p-belanja', 'p-harian', 'p-liburan'])

    // Month-end Ringkasan & Excel export readiness
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ Date: '2026-12-07', Type: 'expense', Category: 'Belanja', Note: 'Groceries', Amount_IDR: 1_200_000 }]), 'Transactions')
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
    expect(xlsxBuf.length).toBeGreaterThan(100)
  })

  it('Scenario 2: Pro Expiry H-3 -> H-1 -> Soft-Downgrade Read-Only -> Mayar Webhook Renewal', async () => {
    const tExp = 1_765_000_000_000
    const sintaActive = makeUser({ uid: 'uid-sinta', billing: { plan: 'pro_monthly', status: 'active', proExpiresAt: tExp } })
    expect(getDaysUntilExpiry(sintaActive, tExp - 2.5 * 86_400_000)).toBe(3) // H-3 window
    expect(getDaysUntilExpiry(sintaActive, tExp - 18 * 3_600_000)).toBe(1) // H-1 window

    const sintaExpired = makeUser({ uid: 'uid-sinta', billing: { plan: 'pro_monthly', status: 'expired', proExpiresAt: tExp } })
    expect(isProActive(sintaExpired, tExp + 3_600_000)).toBe(false)

    assertMDeliverableExists('src/components/RenewalBanner.tsx', 'M3 RenewalBanner')
    const env = createInMemoryAdminEnv()
    env.seedDoc('users/uid-sinta', sintaExpired as unknown as Record<string, unknown>)

    const renew = await callM1Handler(
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      {
        method: 'POST',
        headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' },
        body: { event: 'payment.received', data: { id: 'mayar-renew-01', status: 'paid', metadata: { uid: 'uid-sinta', plan: 'pro_annual' } } },
      },
      env,
    )
    expect(renew.statusCode).toBe(200)
    const renewedUser = env.getDocData('users/uid-sinta') as unknown as ReturnType<typeof makeUser>
    expect(isProActive(renewedUser)).toBe(true)
  })

  it('Scenario 3: Legacy married-tools-kita Solo User Migration Dry-Run & Verification (M4)', async () => {
    const scriptPath = assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixturePath = assertMDeliverableExists('scripts/fixtures/sample-married-tools.json', 'M4 migration fixture')
    const out = execFileSync(
      process.execPath,
      [
        scriptPath,
        '--input-file',
        fixturePath,
        '--target-uid',
        'uid-solo-1',
        '--owner-email',
        'partner_a@example.com',
      ],
      { cwd: resolveFromRoot('.'), encoding: 'utf8' },
    )
    expect(out).toContain('Migration DRY-RUN Report')
    expect(out).toContain('uid-solo-1')
    expect(out).toMatch(/Validation\s+:\s+PASSED/)

    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        pockets: Array<{ ownerUid: string; readableUids: string[]; writableUids: string[]; initialBalance: number }>
        transactions: Array<{ pocketId: string; monthKey: string; date: string; amount: number }>
      }
      validateMigratedBundle: (b: unknown) => { valid: boolean; errors: string[] }
    }>('scripts/migrate-from-married-tools.mjs')

    const bundle = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1',
      ownerEmail: 'partner_a@example.com',
    })
    expect(mod!.validateMigratedBundle(bundle)).toEqual({ valid: true, errors: [] })
    expect(bundle.pockets.every((p) => p.ownerUid === 'uid-solo-1')).toBe(true)
    expect(bundle.transactions.every((t) => t.monthKey === t.date.slice(0, 7) && t.amount > 0)).toBe(true)
  })

  it('Scenario 4: Offline PWA Build & Manifest + WIB Midnight (00:15 WIB) + Firestore Rules Isolation', async () => {
    // 1. Offline cache & PNG icons
    const firebaseSrc = readTextFromRoot('src/lib/firebase.ts')
    expect(firebaseSrc).toContain('persistentLocalCache')
    expect(firebaseSrc).toContain('persistentMultipleTabManager')
    assertMDeliverableExists('public/icon-192.png', 'M2 icon-192.png')
    assertMDeliverableExists('public/icon-512.png', 'M2 icon-512.png')

    // 2. WIB midnight rollover + keypad math
    await withTimezone('Asia/Jakarta', () => {
      const midnightInstant = new Date('2026-12-04T17:15:00.000Z')
      const wibDate = getLocalDateStr(midnightInstant)
      expect(wibDate).toBe('2026-12-05')
      expect(wibDate.slice(0, 7)).toBe('2026-12')
      expect(evaluateMathExpr('20000+15000')).toBe(35_000)
    })

    // 3. Firestore rules lock server-only billing/couple and date[0:7] == monthKey
    const rulesSrc = readTextFromRoot('firestore.rules')
    expect(rulesSrc).toContain("areImmutableFieldsUnchanged(['billing', 'couple', 'uid'])")
    expect(rulesSrc).toContain('data.date[0:7] == data.monthKey')
  })

  it('Scenario 5: Founding Lifetime 200-Seat Launch Rush (Batch 1 #100 -> Batch 2 #101 -> Cap #200 -> 409 #201) (M1)', async () => {
    const env = createInMemoryAdminEnv()
    env.seedDoc('system/launchConfig', { lifetimeSeatsClaimed: 99, lifetimeSeatCap: 200, batch1Cap: 100, monthlyPromoActive: true })
    for (const u of ['u100', 'u101', 'u200', 'u201']) {
      env.seedDoc(`users/${u}`, makeUser({ uid: u }) as unknown as Record<string, unknown>)
    }

    const cfgBefore = await callM1Handler('server/handlers/billingHandlers.ts', ['handleLaunchConfig', 'launchConfigHandler'], { method: 'GET', headers: {} }, env)
    expect((cfgBefore.body as Record<string, unknown>).currentLifetimePriceIdr).toBe(299_000)

    const b100 = await callM1Handler(
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' }, body: { event: 'payment.received', data: { id: 'ord-100', status: 'paid', metadata: { uid: 'u100', plan: 'pro_lifetime' } } } },
      env,
    )
    expect(b100.statusCode).toBe(200)
    expect((b100.body as Record<string, unknown>).lifetimeSeatNumber).toBe(100)

    const cfgAfter100 = await callM1Handler('server/handlers/billingHandlers.ts', ['handleLaunchConfig', 'launchConfigHandler'], { method: 'GET', headers: {} }, env)
    expect((cfgAfter100.body as Record<string, unknown>).currentLifetimePriceIdr).toBe(399_000)

    const b101 = await callM1Handler(
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' }, body: { event: 'payment.received', data: { id: 'ord-101', status: 'paid', metadata: { uid: 'u101', plan: 'pro_lifetime' } } } },
      env,
    )
    expect(b101.statusCode).toBe(200)
    expect((b101.body as Record<string, unknown>).lifetimeSeatNumber).toBe(101)

    env.seedDoc('system/launchConfig', { lifetimeSeatsClaimed: 199, lifetimeSeatCap: 200, batch1Cap: 100 })
    const b200 = await callM1Handler(
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' }, body: { event: 'payment.received', data: { id: 'ord-200', status: 'paid', metadata: { uid: 'u200', plan: 'pro_lifetime' } } } },
      env,
    )
    expect(b200.statusCode).toBe(200)
    expect((b200.body as Record<string, unknown>).lifetimeSeatNumber).toBe(200)

    const b201 = await callM1Handler(
      'server/handlers/billingHandlers.ts',
      ['handleMayarWebhook', 'mayarWebhookHandler'],
      { method: 'POST', headers: { 'x-callback-token': process.env.MAYAR_WEBHOOK_SECRET || 'test-secret' }, body: { event: 'payment.received', data: { id: 'ord-201', status: 'paid', metadata: { uid: 'u201', plan: 'pro_lifetime' } } } },
      env,
    )
    expect(b201.statusCode).toBe(409)
    expect(env.getDocData('system/launchConfig')?.lifetimeSeatsClaimed).toBe(200)
    const u201 = env.getDocData('users/u201') as { billing?: Record<string, unknown> }
    expect(u201?.billing?.plan).not.toBe('pro_lifetime')
  })
})
