import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const batchOps: Array<{ op: 'set' | 'update' | 'delete'; path: string; data?: Record<string, unknown> }> = []

vi.mock('../src/lib/firebase', () => ({
  isFirebaseConfigured: true,
  app: {},
  auth: {},
  db: { __mockDb: true },
}))

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ path: name }),
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}`, id }),
  query: vi.fn(),
  where: vi.fn(),
  onSnapshot: vi.fn(),
  setDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
    batchOps.push({ op: 'set', path: ref.path, data })
  },
  updateDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
    batchOps.push({ op: 'update', path: ref.path, data })
  },
  deleteDoc: async (ref: { path: string }) => {
    batchOps.push({ op: 'delete', path: ref.path })
  },
  writeBatch: () => ({
    set: (ref: { path: string }, data: Record<string, unknown>) => {
      batchOps.push({ op: 'set', path: ref.path, data })
    },
    update: (ref: { path: string }, data: Record<string, unknown>) => {
      batchOps.push({ op: 'update', path: ref.path, data })
    },
    delete: (ref: { path: string }) => {
      batchOps.push({ op: 'delete', path: ref.path })
    },
    commit: async () => undefined,
  }),
}))

import { computePocketMetrics, filterPocketsByScope } from '../src/lib/pocketMath'
import {
  addTransactionInDb,
  deleteTransactionInDb,
  updateTransactionInDb,
} from '../src/services/firestoreService'
import { DEMO_POCKETS, DEMO_TRANSACTIONS, DEMO_UID, DEMO_PARTNER_UID } from '../src/data/demoData'
import BerandaPage from '../src/pages/BerandaPage'
import PocketPage from '../src/pages/PocketPage'
import QuickLogSheet from '../src/components/QuickLogSheet'
import {
  ensureBrowserGlobalsForSsr,
  makePocket,
  makeTx,
  makeUser,
  readTextFromRoot,
} from './helpers/testFixtures'

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
  batchOps.length = 0
})

// ===========================================================================
// AREA 3: Transfers, Cross-Privacy Masking & Refund/Cashback (#5, #6)
// ===========================================================================
describe('Area 3: Transfers, Cross-Privacy Masking & Refund — Tier 1 (Feature Coverage)', () => {
  it('T1-TRNS-01: paired transfer creates out (-300k) and in (+300k) legs sharing transferGroupId and updates balances', async () => {
    const user = makeUser({ uid: 'u1', profile: { displayName: 'Wahyu' } })
    const pA = makePocket({ id: 'p-a', ownerUid: 'u1', visibility: 'private', initialBalance: 1_000_000 })
    const pB = makePocket({ id: 'p-b', ownerUid: 'u1', visibility: 'private', initialBalance: 200_000 })

    await addTransactionInDb(user, [pA, pB], {
      type: 'transfer',
      amount: 300_000,
      pocketId: 'p-a',
      toPocketId: 'p-b',
      categoryId: 'lainnya',
      note: 'Top up',
      date: '2026-12-04',
    })

    const txSets = batchOps.filter((o) => o.op === 'set' && o.path.startsWith('transactions/'))
    expect(txSets).toHaveLength(2)

    const outLeg = txSets.find((o) => o.data?.transferDirection === 'out')!.data!
    const inLeg = txSets.find((o) => o.data?.transferDirection === 'in')!.data!
    expect(outLeg.transferGroupId).toBeTruthy()
    expect(inLeg.transferGroupId).toBe(outLeg.transferGroupId)
    expect(outLeg.pocketId).toBe('p-a')
    expect(inLeg.pocketId).toBe('p-b')

    const txs = [
      makeTx(outLeg as Partial<ReturnType<typeof makeTx>>),
      makeTx(inLeg as Partial<ReturnType<typeof makeTx>>),
    ]
    expect(computePocketMetrics(pA, txs, '2026-12', 'u1').balance).toBe(700_000)
    expect(computePocketMetrics(pB, txs, '2026-12', 'u1').balance).toBe(500_000)
  })

  it('T1-TRNS-02: transfers never inflate monthExpense or monthIncome on source or destination pockets', () => {
    const pA = makePocket({ id: 'p-a', ownerUid: 'u1', initialBalance: 1_000_000 })
    const pB = makePocket({ id: 'p-b', ownerUid: 'u1', initialBalance: 200_000 })
    const txs = [
      makeTx({
        id: 't-out',
        pocketId: 'p-a',
        type: 'transfer',
        amount: 300_000,
        transferGroupId: 'g1',
        transferDirection: 'out',
        date: '2026-12-04',
      }),
      makeTx({
        id: 't-in',
        pocketId: 'p-b',
        type: 'transfer',
        amount: 300_000,
        transferGroupId: 'g1',
        transferDirection: 'in',
        date: '2026-12-04',
      }),
    ]

    const mA = computePocketMetrics(pA, txs, '2026-12', 'u1')
    const mB = computePocketMetrics(pB, txs, '2026-12', 'u1')
    expect(mA.monthExpense).toBe(0)
    expect(mA.monthIncome).toBe(0)
    expect(mB.monthExpense).toBe(0)
    expect(mB.monthIncome).toBe(0)
  })

  it('T1-TRNS-03: cross-privacy private -> shared transfer masks in-leg counterpartyLabel & fallback note', async () => {
    const wahyu = makeUser({
      uid: 'u-wahyu',
      profile: { displayName: 'Wahyu' },
      couple: { coupleId: 'c1', partnerUid: 'u-dini', partnerName: 'Dini' },
    })
    const pPriv = makePocket({
      id: 'p-utama',
      ownerUid: 'u-wahyu',
      name: 'Dompet Utama',
      visibility: 'private',
      readableUids: ['u-wahyu'],
      writableUids: ['u-wahyu'],
    })
    const pShared = makePocket({
      id: 'p-liburan',
      ownerUid: 'u-wahyu',
      name: 'Dana Liburan',
      visibility: 'shared',
      coupleId: 'c1',
      readableUids: ['u-wahyu', 'u-dini'],
      writableUids: ['u-wahyu', 'u-dini'],
    })

    await addTransactionInDb(wahyu, [pPriv, pShared], {
      type: 'transfer',
      amount: 500_000,
      pocketId: 'p-utama',
      toPocketId: 'p-liburan',
      categoryId: 'lainnya',
      note: '',
      date: '2026-12-04',
    })

    const txSets = batchOps.filter((o) => o.op === 'set' && o.path.startsWith('transactions/'))
    const outLeg = txSets.find((o) => o.data?.transferDirection === 'out')!.data!
    const inLeg = txSets.find((o) => o.data?.transferDirection === 'in')!.data!

    expect(outLeg.readableUids).toEqual(['u-wahyu'])
    expect(outLeg.counterpartyLabel).toBe('Dana Liburan')
    expect(inLeg.readableUids).toEqual(['u-wahyu', 'u-dini'])
    expect(inLeg.counterpartyLabel).toBe('Transfer dari Wahyu')
    expect(inLeg.note).toBe('Transfer dari Wahyu')
    expect(String(inLeg.note)).not.toContain('Dompet Utama')
    expect(String(inLeg.counterpartyLabel)).not.toContain('Dompet Utama')
  })

  it('T1-TRNS-04: editing or deleting one leg of a paired transfer updates/deletes both writable legs', async () => {
    const wahyu = makeUser({ uid: 'u-wahyu' })
    const pA = makePocket({ id: 'p-a', ownerUid: 'u-wahyu' })
    const pB = makePocket({ id: 'p-b', ownerUid: 'u-wahyu' })

    const outLeg = makeTx({
      id: 'tx-out-1',
      pocketId: 'p-a',
      type: 'transfer',
      amount: 300_000,
      transferGroupId: 'grp-9',
      transferDirection: 'out',
      readableUids: ['u-wahyu'],
      writableUids: ['u-wahyu'],
    })
    const inLeg = makeTx({
      id: 'tx-in-1',
      pocketId: 'p-b',
      type: 'transfer',
      amount: 300_000,
      transferGroupId: 'grp-9',
      transferDirection: 'in',
      readableUids: ['u-wahyu'],
      writableUids: ['u-wahyu'],
    })

    await updateTransactionInDb(
      wahyu,
      [pA, pB],
      outLeg,
      {
        type: 'transfer',
        amount: 450_000,
        pocketId: 'p-a',
        categoryId: 'lainnya',
        note: 'Updated transfer',
        date: '2026-12-04',
      },
      [outLeg, inLeg],
    )

    const updates = batchOps.filter((o) => o.op === 'update')
    expect(updates).toHaveLength(2)
    expect(updates.every((u) => u.data?.amount === 450_000)).toBe(true)

    batchOps.length = 0
    await deleteTransactionInDb(outLeg, [outLeg, inLeg], 'u-wahyu')
    const deletes = batchOps.filter((o) => o.op === 'delete')
    expect(deletes.map((d) => d.path).sort()).toEqual(['transactions/tx-in-1', 'transactions/tx-out-1'])
  })

  it('T1-TRNS-05: refund reduces monthExpense (200k - 50k = 150k) and adds to balance without inflating monthIncome', () => {
    const pocket = makePocket({ id: 'p-1', ownerUid: 'u1', initialBalance: 1_000_000 })
    const exp = makeTx({ id: 't1', pocketId: 'p-1', type: 'expense', amount: 200_000, date: '2026-12-01' })
    const ref = makeTx({ id: 't2', pocketId: 'p-1', type: 'refund', amount: 50_000, date: '2026-12-02' })

    const mAsc = computePocketMetrics(pocket, [exp, ref], '2026-12', 'u1')
    expect(mAsc.monthExpense).toBe(150_000)
    expect(mAsc.balance).toBe(850_000)
    expect(mAsc.monthIncome).toBe(0)

    // Real Firestore subscription sorts newest-first ([refund, expense])!
    const mNewestFirst = computePocketMetrics(pocket, [ref, exp], '2026-12', 'u1')
    expect(mNewestFirst.monthExpense).toBe(150_000)
    expect(mNewestFirst.balance).toBe(850_000)
  })

  it('T1-TRNS-06: QuickLogSheet renders and implements Refund / Cashback toggle contract for income tab', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const htmlCreate = renderToStaticMarkup(
      React.createElement(QuickLogSheet, {
        open: true,
        currentUid: 'u1',
        userDisplayName: 'Wahyu',
        onClose: () => undefined,
        onSubmit: () => undefined,
        writablePockets: [p],
        allVisiblePockets: [p],
        defaultPocketId: 'p1',
        locale: 'id',
      }),
    )
    expect(htmlCreate).toContain('Pengeluaran')
    expect(htmlCreate).toContain('Pemasukan')
    expect(htmlCreate).toContain('Transfer')

    const refundTx = makeTx({ id: 't-ref', pocketId: 'p1', type: 'refund', amount: 50_000, date: '2026-12-04' })
    const htmlRefund = renderToStaticMarkup(
      React.createElement(QuickLogSheet, {
        open: true,
        editingTx: refundTx,
        currentUid: 'u1',
        userDisplayName: 'Wahyu',
        onClose: () => undefined,
        onSubmit: () => undefined,
        writablePockets: [p],
        allVisiblePockets: [p],
        defaultPocketId: 'p1',
        locale: 'id',
      }),
    )
    expect(htmlRefund).toContain('Perbarui')
    expect(htmlRefund).toContain('Edit Transaksi')

    const src = readTextFromRoot('src/components/QuickLogSheet.tsx')
    expect(src).toContain('isRefund')
    expect(src).toContain('role="switch"')
    expect(src).toContain("isRefund ? 'refund' : 'income'")
    expect(src).toContain('t.refundToggle')
  })
})

describe('Area 3: Transfers, Cross-Privacy Masking & Refund — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-TRNS-01: refund > monthExpense floors monthExpense and myMonthExpense at 0 (both orderings)', () => {
    const pocket = makePocket({ id: 'p-1', ownerUid: 'u1', initialBalance: 1_000_000 })
    const exp = makeTx({ id: 't1', pocketId: 'p-1', type: 'expense', amount: 100_000, createdByUid: 'u1', date: '2026-12-01' })
    const ref = makeTx({ id: 't2', pocketId: 'p-1', type: 'refund', amount: 250_000, createdByUid: 'u1', date: '2026-12-03' })

    const m1 = computePocketMetrics(pocket, [exp, ref], '2026-12', 'u1')
    expect(m1.monthExpense).toBe(0)
    expect(m1.myMonthExpense).toBe(0)
    expect(m1.balance).toBe(1_150_000)

    const m2 = computePocketMetrics(pocket, [ref, exp], '2026-12', 'u1')
    expect(m2.monthExpense).toBe(0)
    expect(m2.myMonthExpense).toBe(0)
    expect(m2.balance).toBe(1_150_000)
  })

  it('T2-TRNS-02: private -> readonly masks in-leg; shared -> private keeps in-leg private [uidA]', async () => {
    const wahyu = makeUser({ uid: 'uA', profile: { displayName: 'Wahyu' } })
    const pPriv = makePocket({
      id: 'p-priv',
      ownerUid: 'uA',
      name: 'Rahasia',
      visibility: 'private',
      readableUids: ['uA'],
      writableUids: ['uA'],
    })
    const pRo = makePocket({
      id: 'p-ro',
      ownerUid: 'uA',
      name: 'Pantau',
      visibility: 'readonly',
      readableUids: ['uA', 'uB'],
      writableUids: ['uA'],
    })
    const pShared = makePocket({
      id: 'p-sh',
      ownerUid: 'uA',
      name: 'Bersama',
      visibility: 'shared',
      readableUids: ['uA', 'uB'],
      writableUids: ['uA', 'uB'],
    })

    // private -> readonly
    await addTransactionInDb(wahyu, [pPriv, pRo], {
      type: 'transfer',
      amount: 100_000,
      pocketId: 'p-priv',
      toPocketId: 'p-ro',
      categoryId: 'lainnya',
      note: '',
      date: '2026-12-04',
    })
    const roIn = batchOps.find((o) => o.op === 'set' && o.data?.transferDirection === 'in')!.data!
    expect(roIn.counterpartyLabel).toBe('Transfer dari Wahyu')

    // shared -> private
    batchOps.length = 0
    await addTransactionInDb(wahyu, [pShared, pPriv], {
      type: 'transfer',
      amount: 100_000,
      pocketId: 'p-sh',
      toPocketId: 'p-priv',
      categoryId: 'lainnya',
      note: 'Tarik balik',
      date: '2026-12-04',
    })
    const shOut = batchOps.find((o) => o.op === 'set' && o.data?.transferDirection === 'out')!.data!
    const privIn = batchOps.find((o) => o.op === 'set' && o.data?.transferDirection === 'in')!.data!
    expect(shOut.readableUids).toEqual(['uA', 'uB'])
    expect(privIn.readableUids).toEqual(['uA'])
    expect(privIn.writableUids).toEqual(['uA'])
  })

  it('T2-TRNS-03: partner deleting/editing shared in-leg cannot touch owner private out-leg', async () => {
    const partner = makeUser({ uid: 'uB', profile: { displayName: 'Dini' } })
    const pPriv = makePocket({ id: 'p-priv', ownerUid: 'uA', visibility: 'private', readableUids: ['uA'], writableUids: ['uA'] })
    const pShared = makePocket({ id: 'p-sh', ownerUid: 'uA', visibility: 'shared', readableUids: ['uA', 'uB'], writableUids: ['uA', 'uB'] })

    const outLeg = makeTx({
      id: 'tx-out',
      pocketId: 'p-priv',
      type: 'transfer',
      amount: 500_000,
      transferGroupId: 'grp-priv-sh',
      transferDirection: 'out',
      createdByUid: 'uA',
      readableUids: ['uA'],
      writableUids: ['uA'],
    })
    const inLeg = makeTx({
      id: 'tx-in',
      pocketId: 'p-sh',
      type: 'transfer',
      amount: 500_000,
      transferGroupId: 'grp-priv-sh',
      transferDirection: 'in',
      createdByUid: 'uA',
      readableUids: ['uA', 'uB'],
      writableUids: ['uA', 'uB'],
    })

    await updateTransactionInDb(
      partner,
      [pPriv, pShared],
      inLeg,
      {
        type: 'transfer',
        amount: 600_000,
        pocketId: 'p-sh',
        categoryId: 'lainnya',
        note: 'Partner edit',
        date: '2026-12-04',
      },
      [outLeg, inLeg],
    )
    const updatedPaths = batchOps.filter((o) => o.op === 'update').map((o) => o.path)
    expect(updatedPaths).toEqual(['transactions/tx-in'])

    batchOps.length = 0
    await deleteTransactionInDb(inLeg, [outLeg, inLeg], 'uB')
    const deletedPaths = batchOps.filter((o) => o.op === 'delete').map((o) => o.path)
    expect(deletedPaths).toEqual(['transactions/tx-in'])
  })

  it('T2-TRNS-04: transfer in Nov 2026 carries over to Dec 2026 balance with 0 Dec expense/income', () => {
    const pA = makePocket({ id: 'p-a', initialBalance: 5_000_000 })
    const pB = makePocket({ id: 'p-b', initialBalance: 1_000_000 })
    const txs = [
      makeTx({ id: 't1', pocketId: 'p-a', type: 'transfer', amount: 1_500_000, transferDirection: 'out', date: '2026-11-30' }),
      makeTx({ id: 't2', pocketId: 'p-b', type: 'transfer', amount: 1_500_000, transferDirection: 'in', date: '2026-11-30' }),
    ]
    const mA = computePocketMetrics(pA, txs, '2026-12', 'u1')
    const mB = computePocketMetrics(pB, txs, '2026-12', 'u1')
    expect(mA.balance).toBe(3_500_000)
    expect(mB.balance).toBe(2_500_000)
    expect(mA.monthExpense).toBe(0)
    expect(mB.monthIncome).toBe(0)
  })

  it('T2-TRNS-05: QuickLogSheet blocks same-pocket transfer (toPocketId === pocketId)', () => {
    const src = readTextFromRoot('src/components/QuickLogSheet.tsx')
    expect(src.includes('toPocketId === pocketId') || src.includes('pocketId === toPocketId')).toBe(true)
    expect(src).toContain('Pilih pocket tujuan yang berbeda')
    expect(src).toContain('Choose a different destination pocket')
  })
})

// ===========================================================================
// AREA 4: Pockets, Privacy Scope & Visibility Downgrade Guard (#8, #9, #13)
// ===========================================================================
describe('Area 4: Pockets, Privacy Scope & Downgrade Guard — Tier 1 (Feature Coverage)', () => {
  it('T1-POCK-01: computePocketMetrics calculates wallet (null), budget (25%), and goal (35%) progressPct', () => {
    const w = makePocket({ id: 'pw', mode: 'wallet', initialBalance: 4_000_000 })
    const b = makePocket({ id: 'pb', mode: 'budget', initialBalance: 2_000_000, monthlyBudget: 2_000_000 })
    const g = makePocket({ id: 'pg', mode: 'goal', initialBalance: 4_000_000, targetAmount: 10_000_000 })
    const txs = [
      makeTx({ id: 'tw', pocketId: 'pw', type: 'expense', amount: 500_000, date: '2026-12-04' }),
      makeTx({ id: 'tb', pocketId: 'pb', type: 'expense', amount: 500_000, date: '2026-12-04' }),
      makeTx({ id: 'tg', pocketId: 'pg', type: 'expense', amount: 500_000, date: '2026-12-04' }),
    ]

    expect(computePocketMetrics(w, txs, '2026-12', 'u1').progressPct).toBeNull()
    expect(computePocketMetrics(b, txs, '2026-12', 'u1').progressPct).toBe(25)
    const goalRes = computePocketMetrics(g, txs, '2026-12', 'u1')
    expect(goalRes.balance).toBe(3_500_000)
    expect(goalRes.progressPct).toBe(35)
  })

  it('T1-POCK-02: archived pocket is excluded from filterPocketsByScope while transactions stay in history', () => {
    const p1 = makePocket({ id: 'p-1', ownerUid: 'u1', name: 'Aktif', archived: false })
    const p2 = makePocket({ id: 'p-2', ownerUid: 'u1', name: 'Lama', archived: true })
    const filtered = filterPocketsByScope([p1, p2], 'self', 'u1')
    expect(filtered.map((p) => p.id)).toEqual(['p-1'])
  })

  it('T1-POCK-03: filterPocketsByScope enforces self, partner, and combined (excluding private)', () => {
    const aPriv = makePocket({ id: 'a-priv', ownerUid: 'uA', visibility: 'private', readableUids: ['uA'], writableUids: ['uA'] })
    const aRo = makePocket({ id: 'a-ro', ownerUid: 'uA', visibility: 'readonly', readableUids: ['uA', 'uB'], writableUids: ['uA'] })
    const bPriv = makePocket({ id: 'b-priv', ownerUid: 'uB', visibility: 'private', readableUids: ['uB'], writableUids: ['uB'] })
    const bRo = makePocket({ id: 'b-ro', ownerUid: 'uB', visibility: 'readonly', readableUids: ['uA', 'uB'], writableUids: ['uB'] })
    const shared = makePocket({ id: 'sh', ownerUid: 'uA', visibility: 'shared', readableUids: ['uA', 'uB'], writableUids: ['uA', 'uB'] })
    const all = [aPriv, aRo, bPriv, bRo, shared]

    expect(filterPocketsByScope(all, 'self', 'uA').map((p) => p.id)).toEqual(['a-priv', 'a-ro', 'sh'])
    expect(filterPocketsByScope(all, 'partner', 'uA').map((p) => p.id)).toEqual(['b-ro', 'sh'])
    expect(filterPocketsByScope(all, 'combined', 'uA').map((p) => p.id)).toEqual(['a-ro', 'b-ro', 'sh'])
  })

  it('T1-POCK-04: DEMO_POCKETS and DEMO_TRANSACTIONS verify baseline demo scope isolation', () => {
    const combined = filterPocketsByScope(DEMO_POCKETS, 'combined', DEMO_UID)
    expect(combined.some((p) => p.visibility === 'private')).toBe(false)
    expect(DEMO_TRANSACTIONS.some((tx) => tx.counterpartyLabel === 'Transfer dari Wahyu')).toBe(true)
    const partnerOnly = filterPocketsByScope(DEMO_POCKETS, 'partner', DEMO_UID)
    expect(partnerOnly.every((p) => p.visibility === 'shared' || p.ownerUid === DEMO_PARTNER_UID)).toBe(true)
  })

  it('T1-POCK-05: PocketPage enforces M2 visibility downgrade guard (shared -> private/readonly blocked when partner tx exists)', () => {
    const src = readTextFromRoot('src/pages/PocketPage.tsx')
    const hasDowngradeGuard =
      src.includes("editingPocket.visibility === 'shared'") &&
      src.includes('createdByUid') &&
      (src.includes("visibility === 'private'") || src.includes("visibility !== 'shared'"))
    expect(
      hasDowngradeGuard,
      'Missing M2 deliverable: PocketPage visibility downgrade guard (shared -> private/readonly blocked if partner tx exists)',
    ).toBe(true)
  })

  it('T1-POCK-06: PocketPage disables visibility editing for non-owner on shared pockets', () => {
    const src = readTextFromRoot('src/pages/PocketPage.tsx')
    expect(src).toContain('isNonOwnerEdit')
    expect(src).toMatch(/const\s+isDisabled\s*=\s*isNonOwnerEdit\b/)
    expect(src).toContain('disabled={isDisabled}')
  })
})

describe('Area 4: Pockets, Privacy Scope & Downgrade Guard — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-POCK-01: PocketPage Archive button is only enabled when activeOwnCount > 1 (partner shared does not satisfy)', () => {
    const u1 = makeUser({ uid: 'u1' })
    const ownPocket = makePocket({ id: 'p-own', ownerUid: 'u1', name: 'Satu-satunya', visibility: 'private' })
    const partnerShared = makePocket({
      id: 'p-part',
      ownerUid: 'u2',
      name: 'Shared Partner',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })

    const html = renderToStaticMarkup(
      React.createElement(PocketPage, {
        user: u1,
        pockets: [ownPocket, partnerShared],
        transactions: [],
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onCreatePocket: () => undefined,
        onUpdatePocket: () => undefined,
        onArchivePocket: () => undefined,
        onOpenUpgrade: () => undefined,
      }),
    )
    expect(html).toContain('Satu-satunya')
    // Neither own pocket (activeOwnCount === 1) nor partner pocket (!isOwner) should render Arsipkan
    expect(html).not.toContain('Arsipkan')
  })

  it('T2-POCK-02: PocketPage visibility downgrade guard covers past-month partner transactions without monthKey filter', () => {
    const src = readTextFromRoot('src/pages/PocketPage.tsx')
    const hasGuardAcrossAllMonths =
      src.includes("editingPocket.visibility === 'shared'") &&
      src.includes('createdByUid !== editingPocket.ownerUid') &&
      !src.match(/hasPartnerTx[\s\S]{0,120}monthKey/)
    expect(
      hasGuardAcrossAllMonths,
      'Missing M2 deliverable: PocketPage visibility downgrade guard across all historical months',
    ).toBe(true)
  })

  it('T2-POCK-03: PocketPage accepts optional softDowngrade prop and renders Read-Only / Unlock Pro state', () => {
    const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
    const p1 = makePocket({ id: 'p1', ownerUid: 'u1', name: 'Dompet Utama' })
    const pExcess = makePocket({ id: 'p-excess', ownerUid: 'u1', name: 'Pocket Berlebih' })

    const html = renderToStaticMarkup(
      React.createElement(PocketPage, {
        user: freeUser,
        pockets: [p1, pExcess],
        transactions: [],
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onCreatePocket: () => undefined,
        onUpdatePocket: () => undefined,
        onArchivePocket: () => undefined,
        onOpenUpgrade: () => undefined,
        softDowngrade: {
          isDowngraded: true,
          lockedPocketIds: new Set(['p-excess']),
          canCreatePocket: false,
          canUseShared: false,
        },
      }),
    )
    expect(html).toContain('Mode Hanya-Baca')
    expect(html).toContain('Hanya Baca')
    expect(html).toContain('Buka Pro')
  })

  it('T2-POCK-04: computePocketMetrics excludes transactions from future months (tx.monthKey <= monthKey)', () => {
    const p = makePocket({ id: 'p1', initialBalance: 1_000_000 })
    const futureTx = makeTx({ id: 'tf', pocketId: 'p1', type: 'expense', amount: 500_000, date: '2027-01-05', monthKey: '2027-01' })
    const dec = computePocketMetrics(p, [futureTx], '2026-12', 'u1')
    expect(dec.balance).toBe(1_000_000)
    expect(dec.monthExpense).toBe(0)
  })

  it('T2-POCK-05: Goal pocket clamps negative balance progressPct at 0 and returns null when targetAmount is 0', () => {
    const gZero = makePocket({ id: 'gz', mode: 'goal', initialBalance: 0, targetAmount: 0 })
    const gPos = makePocket({ id: 'gp', mode: 'goal', initialBalance: 0, targetAmount: 500_000 })
    const exp = makeTx({ id: 'te', pocketId: 'gp', type: 'expense', amount: 100_000, date: '2026-12-04' })

    expect(computePocketMetrics(gZero, [], '2026-12', 'u1').progressPct).toBeNull()
    const res = computePocketMetrics(gPos, [exp], '2026-12', 'u1')
    expect(res.balance).toBe(-100_000)
    expect(res.progressPct).toBe(0)
  })
})

// ===========================================================================
// AREA 5: Beranda Feed, Search, Filter & Sort (#7)
// ===========================================================================
describe('Area 5: Beranda Feed, Search, Filter & Sort — Tier 1 (Feature Coverage)', () => {
  it('T1-FEED-01: BerandaPage self scope hero shows personal spend/balance and +Xrb di Bersama sub-label', () => {
    const pPriv = makePocket({ id: 'p-priv', ownerUid: 'u1', visibility: 'private', initialBalance: 1_000_000 })
    const pShared = makePocket({
      id: 'p-sh',
      ownerUid: 'u1',
      visibility: 'shared',
      initialBalance: 3_000_000,
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const txs = [
      makeTx({ id: 't1', pocketId: 'p-priv', type: 'expense', amount: 100_000, createdByUid: 'u1', date: '2026-12-04' }),
      makeTx({ id: 't2', pocketId: 'p-sh', type: 'expense', amount: 50_000, createdByUid: 'u1', date: '2026-12-04' }),
      makeTx({ id: 't3', pocketId: 'p-sh', type: 'expense', amount: 80_000, createdByUid: 'u2', date: '2026-12-04' }),
    ]

    const html = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [pPriv, pShared],
        transactions: txs,
        customCategories: [],
        currentUid: 'u1',
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )

    expect(html).toContain('Rp 100.000')
    expect(html).toContain('Rp 900.000') // 1M - 100k personal balance
    expect(html).toContain('+50rb di Bersama')
  })

  it('T1-FEED-02: BerandaPage groups by date and daySpend excludes income, refund, and transfer', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1', initialBalance: 1_000_000 })
    const txs = [
      makeTx({ id: 't1', pocketId: 'p1', type: 'expense', amount: 45_000, date: '2026-12-04', note: 'Makan' }),
      makeTx({ id: 't2', pocketId: 'p1', type: 'income', amount: 500_000, date: '2026-12-04', note: 'Bonus' }),
      makeTx({ id: 't3', pocketId: 'p1', type: 'refund', amount: 10_000, date: '2026-12-04', note: 'Cashback' }),
      makeTx({ id: 't4', pocketId: 'p1', type: 'transfer', amount: 200_000, date: '2026-12-04', note: 'Pindah' }),
    ]

    const html = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [p],
        transactions: txs,
        customCategories: [],
        currentUid: 'u1',
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )

    expect(html).toContain('Rp 45.000')
    expect(html).toContain('+Rp 500.000')
    expect(html).toContain('+Rp 10.000')
    expect(html).toContain('-Rp 200.000')
    expect(html).toContain('Refund')
  })

  it('T1-FEED-03: BerandaPage renders search input and localized category labels for filtering', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const txs = [
      makeTx({ id: 't1', pocketId: 'p1', type: 'expense', amount: 28_000, categoryId: 'makan', note: 'Kopi susu', date: '2026-12-04' }),
    ]
    const html = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [p],
        transactions: txs,
        customCategories: [],
        currentUid: 'u1',
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(html).toContain('Cari transaksi...')
    expect(html).toContain('Kopi susu')
  })

  it('T1-FEED-04: BerandaPage implements filter & sort modal options (typeFilter, catFilter, sortBy)', () => {
    const src = readTextFromRoot('src/pages/BerandaPage.tsx')
    expect(src).toContain('typeFilter')
    expect(src).toContain('catFilter')
    expect(src).toContain("sortBy === 'biggest'")
    expect(src).toContain("sortBy === 'smallest'")
    expect(src).toContain("sortBy === 'oldest'")
  })

  it('T1-FEED-05: BerandaPage renders empty state when month has 0 transactions', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const htmlId = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [p],
        transactions: [],
        customCategories: [],
        currentUid: 'u1',
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'id',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(htmlId).toContain('Belum ada transaksi bulan ini')
    expect(htmlId).toContain('Ketuk + di bawah untuk catat dalam 5 detik')
  })

  it('T1-FEED-06: partner readonly transaction row omits delete button and disables edit click', () => {
    const pRo = makePocket({
      id: 'p-ro',
      ownerUid: 'u2',
      visibility: 'readonly',
      readableUids: ['u1', 'u2'],
      writableUids: ['u2'],
    })
    const tx = makeTx({
      id: 't-ro',
      pocketId: 'p-ro',
      createdByUid: 'u2',
      readableUids: ['u1', 'u2'],
      writableUids: ['u2'],
      note: 'Partner entry',
      date: '2026-12-04',
    })

    const html = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [pRo],
        transactions: [tx],
        customCategories: [],
        currentUid: 'u1',
        scope: 'partner',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'en',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(html).toContain('Partner entry')
    expect(html).not.toContain('aria-label="Delete"')

    // Contrast: writable pocket row DOES render delete button
    const pOwn = makePocket({ id: 'p-own', ownerUid: 'u1', visibility: 'private', readableUids: ['u1'], writableUids: ['u1'] })
    const txOwn = makeTx({ id: 't-own', pocketId: 'p-own', createdByUid: 'u1', readableUids: ['u1'], writableUids: ['u1'], note: 'Own entry', date: '2026-12-04' })
    const htmlOwn = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [pOwn],
        transactions: [txOwn],
        customCategories: [],
        currentUid: 'u1',
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'en',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(htmlOwn).toContain('aria-label="Delete"')
  })
})

describe('Area 5: Beranda Feed, Search, Filter & Sort — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-FEED-01: BerandaPage trims whitespace-only search queries cleanly', () => {
    const src = readTextFromRoot('src/pages/BerandaPage.tsx')
    expect(src).toContain('search.trim().toLowerCase()')
  })

  it('T2-FEED-02: BerandaPage sorts date groups by group total under biggest/smallest sort', () => {
    const src = readTextFromRoot('src/pages/BerandaPage.tsx')
    expect(src).toContain('b.total - a.total')
    expect(src).toContain('a.total - b.total')
  })

  it('T2-FEED-03: BerandaPage income typeFilter includes both income and refund types', () => {
    const src = readTextFromRoot('src/pages/BerandaPage.tsx')
    expect(src).toContain("typeFilter === 'income' && tx.type !== 'income' && tx.type !== 'refund'")
  })

  it('T2-FEED-04: BerandaPage renders safely without crashing when archived pocket has historical tx', () => {
    const archivedPocket = makePocket({ id: 'p-arch', ownerUid: 'u1', archived: true })
    const activePocket = makePocket({ id: 'p-act', ownerUid: 'u1', archived: false })
    const histTx = makeTx({ id: 't-hist', pocketId: 'p-arch', date: '2026-11-15', monthKey: '2026-11' })

    const html = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [archivedPocket, activePocket],
        transactions: [histTx],
        customCategories: [],
        currentUid: 'u1',
        scope: 'self',
        monthKey: '2026-11',
        hideAmounts: false,
        locale: 'id',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(html).toContain('Belum ada transaksi bulan ini')
  })

  it('T2-FEED-05: BerandaPage search matches localized category label (Food in en, Makan in id)', () => {
    const src = readTextFromRoot('src/pages/BerandaPage.tsx')
    expect(src).toContain('getCategoryLabel(cat, locale).toLowerCase()')
  })
})
