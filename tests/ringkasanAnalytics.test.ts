import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as XLSX from 'xlsx'
import RingkasanPage, { isMonthLockedForFree } from '../src/pages/RingkasanPage'
import {
  ensureBrowserGlobalsForSsr,
  makePocket,
  makeTx,
  makeUser,
  readTextFromRoot,
  withFixedNow,
  withTimezone,
} from './helpers/testFixtures'

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
})

// ===========================================================================
// AREA 6: Ringkasan Analytics (#14, #15)
// ===========================================================================
describe('Area 6: Ringkasan Analytics — Tier 1 (Feature Coverage)', () => {
  it('T1-RING-01: renders Income (Rp 5.000.000), Expenses (Rp 1.200.000), and category breakdown sorted descending', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const user = makeUser({ uid: 'u1', billing: { plan: 'pro_annual', status: 'active' } })
    const txs = [
      makeTx({ id: 't-inc', pocketId: 'p1', type: 'income', amount: 5_000_000, categoryId: 'gaji', date: '2026-12-01' }),
      makeTx({ id: 't-e1', pocketId: 'p1', type: 'expense', amount: 700_000, categoryId: 'belanja', date: '2026-12-02' }),
      makeTx({ id: 't-e2', pocketId: 'p1', type: 'expense', amount: 350_000, categoryId: 'makan', date: '2026-12-03' }),
      makeTx({ id: 't-e3', pocketId: 'p1', type: 'expense', amount: 150_000, categoryId: 'transport', date: '2026-12-04' }),
    ]

    const html = renderToStaticMarkup(
      React.createElement(RingkasanPage, {
        user,
        pockets: [p],
        transactions: txs,
        customCategories: [],
        scope: 'self',
        viewYear: 2026,
        viewMonth: 11,
        hideAmounts: false,
        locale: 'id',
        onOpenUpgrade: () => undefined,
      }),
    )

    expect(html).toContain('Rp 5.000.000')
    expect(html).toContain('Rp 1.200.000')
    const idxBelanja = html.indexOf('Belanja')
    const idxMakan = html.indexOf('Makan')
    const idxTransport = html.indexOf('Transport')
    expect(idxBelanja).toBeGreaterThan(-1)
    expect(idxMakan).toBeGreaterThan(idxBelanja)
    expect(idxTransport).toBeGreaterThan(idxMakan)
  })

  it('T1-RING-02: RingkasanPage provides 6-month vs 12-month yearly view toggle (M2 upgrade)', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const user = makeUser({ uid: 'u1', billing: { plan: 'pro_annual', status: 'active' } })
    const html = renderToStaticMarkup(
      React.createElement(RingkasanPage, {
        user,
        pockets: [p],
        transactions: [],
        customCategories: [],
        scope: 'self',
        viewYear: 2026,
        viewMonth: 11,
        hideAmounts: false,
        locale: 'id',
        onOpenUpgrade: () => undefined,
      }),
    )

    const has12MoToggle =
      (html.includes('6 Bulan') && html.includes('12 Bulan')) ||
      (html.includes('6B') && html.includes('12B')) ||
      (html.includes('6m') && html.includes('12m')) ||
      /12\s*(Bulan|Month|Bln|Mo)/i.test(html)
    expect(
      has12MoToggle,
      'Missing M2 deliverable: RingkasanPage 6-month / 12-month yearly view toggle',
    ).toBe(true)
  })

  it('T1-RING-03: RingkasanPage supports tap-a-category transaction drilldown (M2 upgrade)', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const user = makeUser({ uid: 'u1', billing: { plan: 'pro_annual', status: 'active' } })
    const txs = [
      makeTx({ id: 't1', pocketId: 'p1', type: 'expense', amount: 150_000, categoryId: 'makan', date: '2026-12-04' }),
      makeTx({ id: 't2', pocketId: 'p1', type: 'expense', amount: 300_000, categoryId: 'makan', date: '2026-12-03' }),
    ]
    const html = renderToStaticMarkup(
      React.createElement(RingkasanPage, {
        user,
        pockets: [p],
        transactions: txs,
        customCategories: [],
        scope: 'self',
        viewYear: 2026,
        viewMonth: 11,
        hideAmounts: false,
        locale: 'id',
        onOpenUpgrade: () => undefined,
      }),
    )
    expect(html).toContain('Ketuk untuk detail')
    expect(html).toContain('2x · 100%')

    const src = readTextFromRoot('src/pages/RingkasanPage.tsx')
    expect(src).toContain('selectedCategoryId')
    expect(src).toContain('drilldownTransactions')
  })

  it('T1-RING-04: RingkasanPage renders Month-over-Month (MoM) comparison insight (M2 upgrade)', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const user = makeUser({ uid: 'u1', billing: { plan: 'pro_annual', status: 'active' } })
    const txs = [
      makeTx({ id: 't-prev', pocketId: 'p1', type: 'expense', amount: 1_000_000, date: '2026-11-10', monthKey: '2026-11' }),
      makeTx({ id: 't-curr', pocketId: 'p1', type: 'expense', amount: 1_250_000, date: '2026-12-10', monthKey: '2026-12' }),
    ]

    const html = renderToStaticMarkup(
      React.createElement(RingkasanPage, {
        user,
        pockets: [p],
        transactions: txs,
        customCategories: [],
        scope: 'self',
        viewYear: 2026,
        viewMonth: 11,
        hideAmounts: false,
        locale: 'id',
        onOpenUpgrade: () => undefined,
      }),
    )

    expect(
      html.includes('25%') || html.includes('+25%'),
      'Missing M2 deliverable: RingkasanPage MoM % comparison insight (+25% for 1M -> 1.25M)',
    ).toBe(true)
  })

  it('T1-RING-05: xlsx workbook round-trip matches RingkasanPage export schema (Date, Pocket, Type, Category, Note, Amount_IDR)', () => {
    const rows = [
      {
        Date: '2026-12-04',
        Pocket: 'Dompet Utama',
        Type: 'expense',
        Category: 'Makan',
        Note: 'Kopi susu',
        Amount_IDR: 28_000,
      },
      {
        Date: '2026-12-01',
        Pocket: 'Dompet Utama',
        Type: 'income',
        Category: 'Gaji',
        Note: 'Gaji Des',
        Amount_IDR: 8_500_000,
      },
    ]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Transactions')
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
    expect(buf.length).toBeGreaterThan(100)

    const parsed = XLSX.read(buf, { type: 'buffer' })
    expect(parsed.SheetNames).toContain('Transactions')
    const parsedRows = XLSX.utils.sheet_to_json(parsed.Sheets['Transactions'])
    expect(parsedRows).toEqual(rows)

    const src = readTextFromRoot('src/pages/RingkasanPage.tsx')
    expect(src).toContain('XLSX.utils.json_to_sheet')
    expect(src).toContain('Expense-${monthKey}.xlsx')
  })

  it('T1-RING-06: Free user sees PRO lock on Excel export and locked bars beyond 3 real calendar months', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const dec15 = new Date('2026-12-15T10:00:00+07:00').getTime()
      await withFixedNow(dec15, () => {
        const p = makePocket({ id: 'p1', ownerUid: 'u1' })
        const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
        const txs = [
          makeTx({ id: 't1', pocketId: 'p1', type: 'expense', amount: 100_000, date: '2026-08-10', monthKey: '2026-08' }),
          makeTx({ id: 't2', pocketId: 'p1', type: 'expense', amount: 200_000, date: '2026-12-10', monthKey: '2026-12' }),
        ]

        const html = renderToStaticMarkup(
          React.createElement(RingkasanPage, {
            user: freeUser,
            pockets: [p],
            transactions: txs,
            customCategories: [],
            scope: 'self',
            viewYear: 2026,
            viewMonth: 11,
            hideAmounts: false,
            locale: 'id',
            onOpenUpgrade: () => undefined,
          }),
        )

        expect(html).toContain('PRO')
        const lockMatches = html.match(/🔒/g) ?? []
        expect(lockMatches.length).toBe(3) // Jul, Aug, Sep locked; Oct, Nov, Dec unlocked
        expect(html).toContain('200rb')
      })
    })
  })
})

describe('Area 6: Ringkasan Analytics — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-RING-01: 3-month real-calendar boundary across Year Wrap (now=2027-01-10 -> Nov/Dec/Jan unlocked, Oct locked)', async () => {
    const jan10Date = new Date('2027-01-10T10:00:00+07:00')
    expect(isMonthLockedForFree(2027, 0, false, jan10Date)).toBe(false)
    expect(isMonthLockedForFree(2026, 11, false, jan10Date)).toBe(false)
    expect(isMonthLockedForFree(2026, 10, false, jan10Date)).toBe(false)
    expect(isMonthLockedForFree(2026, 9, false, jan10Date)).toBe(true)
    expect(isMonthLockedForFree(2026, 9, true, jan10Date)).toBe(false)

    await withTimezone('Asia/Jakarta', async () => {
      const jan10 = jan10Date.getTime()
      await withFixedNow(jan10, () => {
        const p = makePocket({ id: 'p1', ownerUid: 'u1' })
        const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
        const txs = [
          makeTx({ id: 't-oct', pocketId: 'p1', type: 'expense', amount: 111_000, date: '2026-10-05', monthKey: '2026-10' }),
          makeTx({ id: 't-nov', pocketId: 'p1', type: 'expense', amount: 222_000, date: '2026-11-05', monthKey: '2026-11' }),
          makeTx({ id: 't-dec', pocketId: 'p1', type: 'expense', amount: 333_000, date: '2026-12-05', monthKey: '2026-12' }),
          makeTx({ id: 't-jan', pocketId: 'p1', type: 'expense', amount: 444_000, date: '2027-01-05', monthKey: '2027-01' }),
        ]

        const html = renderToStaticMarkup(
          React.createElement(RingkasanPage, {
            user: freeUser,
            pockets: [p],
            transactions: txs,
            customCategories: [],
            scope: 'self',
            viewYear: 2027,
            viewMonth: 0,
            hideAmounts: false,
            locale: 'id',
            onOpenUpgrade: () => undefined,
          }),
        )

        expect(html).not.toContain('111rb') // Oct 2026 must be locked
        expect(html).toContain('222rb') // Nov 2026 unlocked
        expect(html).toContain('333rb') // Dec 2026 unlocked
        expect(html).toContain('444rb') // Jan 2027 unlocked
      })
    })
  })

  it('T2-RING-02: 3-month real-calendar boundary across Feb/Mar (now=2026-03-01 -> Jan/Feb/Mar unlocked, Dec locked)', async () => {
    const mar01Date = new Date('2026-03-01T10:00:00+07:00')
    expect(isMonthLockedForFree(2026, 2, false, mar01Date)).toBe(false)
    expect(isMonthLockedForFree(2026, 1, false, mar01Date)).toBe(false)
    expect(isMonthLockedForFree(2026, 0, false, mar01Date)).toBe(false)
    expect(isMonthLockedForFree(2025, 11, false, mar01Date)).toBe(true)
    const leapFeb29 = new Date('2024-02-29T10:00:00+07:00')
    expect(isMonthLockedForFree(2023, 11, false, leapFeb29)).toBe(false)
    expect(isMonthLockedForFree(2023, 10, false, leapFeb29)).toBe(true)

    await withTimezone('Asia/Jakarta', async () => {
      const mar01 = mar01Date.getTime()
      await withFixedNow(mar01, () => {
        const p = makePocket({ id: 'p1', ownerUid: 'u1' })
        const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
        const txs = [
          makeTx({ id: 't-dec', pocketId: 'p1', type: 'expense', amount: 120_000, date: '2025-12-15', monthKey: '2025-12' }),
          makeTx({ id: 't-jan', pocketId: 'p1', type: 'expense', amount: 150_000, date: '2026-01-15', monthKey: '2026-01' }),
          makeTx({ id: 't-feb', pocketId: 'p1', type: 'expense', amount: 180_000, date: '2026-02-15', monthKey: '2026-02' }),
          makeTx({ id: 't-mar', pocketId: 'p1', type: 'expense', amount: 210_000, date: '2026-03-01', monthKey: '2026-03' }),
        ]

        const html = renderToStaticMarkup(
          React.createElement(RingkasanPage, {
            user: freeUser,
            pockets: [p],
            transactions: txs,
            customCategories: [],
            scope: 'self',
            viewYear: 2026,
            viewMonth: 2,
            hideAmounts: false,
            locale: 'id',
            onOpenUpgrade: () => undefined,
          }),
        )

        expect(html).not.toContain('120rb')
        expect(html).toContain('150rb')
        expect(html).toContain('180rb')
        expect(html).toContain('210rb')
      })
    })
  })

  it('T2-RING-03: viewing historical month (2026-09) in 2026-12 locks ALL 6 older bars (not relative idx < 3)', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const dec15 = new Date('2026-12-15T10:00:00+07:00').getTime()
      await withFixedNow(dec15, () => {
        const p = makePocket({ id: 'p1', ownerUid: 'u1' })
        const freeUser = makeUser({ uid: 'u1', billing: { plan: 'free', status: 'none' } })
        const txs = [
          makeTx({ id: 't-sep', pocketId: 'p1', type: 'expense', amount: 55_000, date: '2026-09-10', monthKey: '2026-09' }),
          makeTx({ id: 't-aug', pocketId: 'p1', type: 'expense', amount: 65_000, date: '2026-08-10', monthKey: '2026-08' }),
        ]

        const html = renderToStaticMarkup(
          React.createElement(RingkasanPage, {
            user: freeUser,
            pockets: [p],
            transactions: txs,
            customCategories: [],
            scope: 'self',
            viewYear: 2026,
            viewMonth: 8, // September 2026 -> all 6 bars (Apr..Sep) are > 3 real calendar months before Dec 2026
            hideAmounts: false,
            locale: 'id',
            onOpenUpgrade: () => undefined,
          }),
        )

        const lockMatches = html.match(/🔒/g) ?? []
        expect(
          lockMatches.length,
          'Missing M2 fix: RingkasanPage must compute 3-month Free boundary against current real calendar month, not idx < 3',
        ).toBeGreaterThanOrEqual(6)
      })
    })
  })

  it('T2-RING-04: MoM comparison avoids NaN/Infinity when previous month spend is 0', () => {
    const p = makePocket({ id: 'p1', ownerUid: 'u1' })
    const user = makeUser({ uid: 'u1', billing: { plan: 'pro_annual', status: 'active' } })
    const txs = [
      makeTx({ id: 't-curr', pocketId: 'p1', type: 'expense', amount: 500_000, date: '2026-12-10', monthKey: '2026-12' }),
    ]

    const html = renderToStaticMarkup(
      React.createElement(RingkasanPage, {
        user,
        pockets: [p],
        transactions: txs,
        customCategories: [],
        scope: 'self',
        viewYear: 2026,
        viewMonth: 11,
        hideAmounts: false,
        locale: 'id',
        onOpenUpgrade: () => undefined,
      }),
    )

    expect(html).not.toContain('Infinity')
    expect(html).not.toContain('NaN')
    // Must also have M2 MoM section present
    const src = readTextFromRoot('src/pages/RingkasanPage.tsx')
    expect(
      /mom|prevMonth|previousMonth/i.test(src),
      'Missing M2 deliverable: RingkasanPage MoM comparison logic',
    ).toBe(true)
  })

  it('T2-RING-05: RingkasanPage blocks empty-month .xlsx download with localized error toast', () => {
    const src = readTextFromRoot('src/pages/RingkasanPage.tsx')
    expect(src).toContain('Tidak ada transaksi untuk diexport')
    expect(src).toContain('No transactions to export')
    expect(src).toContain('if (!hasPro)')
  })
})
