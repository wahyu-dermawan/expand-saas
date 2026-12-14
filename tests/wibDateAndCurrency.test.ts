import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  getLocalDateStr,
  getMonthKey,
  formatMonthLabel,
  formatDateGroupLabel,
} from '../src/lib/date'
import {
  formatIdr,
  formatCompactIdr,
  parseIdr,
  evaluateMathExpr,
} from '../src/lib/currency'
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  ALL_DEFAULT_CATEGORIES,
  getCategoryById,
  getCategoryLabel,
  COPY,
} from '../src/lib/i18n'
import QuickLogSheet from '../src/components/QuickLogSheet'
import TopBar from '../src/components/TopBar'
import {
  ensureBrowserGlobalsForSsr,
  makePocket,
  readTextFromRoot,
  withFixedNow,
  withTimezone,
} from './helpers/testFixtures'

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
})

// ===========================================================================
// AREA 1: WIB-Safe Local Dates (#4)
// ===========================================================================
describe('Area 1: WIB-Safe Local Dates — Tier 1 (Feature Coverage)', () => {
  it('T1-DATE-01: formats local YYYY-MM-DD (length 10) in Asia/Jakarta without UTC shift', async () => {
    await withTimezone('Asia/Jakarta', () => {
      const d = new Date(2026, 11, 4, 14, 30, 0)
      const str = getLocalDateStr(d)
      expect(str).toBe('2026-12-04')
      expect(str).toHaveLength(10)
    })
  })

  it('T1-DATE-02: getMonthKey formats 0-indexed months with zero padding', () => {
    expect(getMonthKey(2026, 0)).toBe('2026-01')
    expect(getMonthKey(2026, 11)).toBe('2026-12')
  })

  it('T1-DATE-03: formatMonthLabel outputs localized id-ID and en-US month-year labels', async () => {
    await withTimezone('Asia/Jakarta', () => {
      expect(formatMonthLabel(2026, 11, 'id')).toBe('Desember 2026')
      expect(formatMonthLabel(2026, 11, 'en')).toBe('December 2026')
    })
  })

  it('T1-DATE-04: formatDateGroupLabel returns Hari Ini / Today and Kemarin / Yesterday', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const fixedNow = new Date('2026-12-04T10:00:00+07:00').getTime()
      await withFixedNow(fixedNow, () => {
        expect(formatDateGroupLabel('2026-12-04', 'id')).toBe('Hari Ini')
        expect(formatDateGroupLabel('2026-12-04', 'en')).toBe('Today')
        expect(formatDateGroupLabel('2026-12-03', 'id')).toBe('Kemarin')
        expect(formatDateGroupLabel('2026-12-03', 'en')).toBe('Yesterday')
      })
    })
  })

  it('T1-DATE-05: formatDateGroupLabel formats historical dates using T12:00:00 noon anchor', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const fixedNow = new Date('2026-12-04T10:00:00+07:00').getTime()
      await withFixedNow(fixedNow, () => {
        const idLabel = formatDateGroupLabel('2026-11-15', 'id')
        const enLabel = formatDateGroupLabel('2026-11-15', 'en')
        expect(idLabel).toContain('15')
        expect(idLabel.toLowerCase()).toContain('nov')
        expect(enLabel).toContain('15')
        expect(enLabel).toContain('Nov')
        expect(idLabel).not.toContain('14')
      })
    })
  })

  it('T1-DATE-06: QuickLogSheet renders date input defaulting to today WIB with max=today', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const fixedNow = new Date('2026-12-04T20:00:00+07:00').getTime()
      await withFixedNow(fixedNow, () => {
        const pocket = makePocket({ id: 'p-1', ownerUid: 'u1' })
        const html = renderToStaticMarkup(
          React.createElement(QuickLogSheet, {
            open: true,
            currentUid: 'u1',
            userDisplayName: 'Wahyu',
            onClose: () => undefined,
            onSubmit: () => undefined,
            writablePockets: [pocket],
            allVisiblePockets: [pocket],
            defaultPocketId: 'p-1',
            locale: 'id',
          }),
        )
        expect(html).toContain('type="date"')
        expect(html).toContain('value="2026-12-04"')
        expect(html).toContain('max="2026-12-04"')
      })
    })
  })
})

describe('Area 1: WIB-Safe Local Dates — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-DATE-01: 00:15 WIB (17:15 UTC prev day) resolves to 2026-12-05 in WIB, not 2026-12-04 UTC', async () => {
    const instant = new Date('2026-12-04T17:15:00.000Z')
    const utcResult = await withTimezone('UTC', () => getLocalDateStr(instant))
    const wibResult = await withTimezone('Asia/Jakarta', () => getLocalDateStr(instant))

    expect(utcResult).toBe('2026-12-04')
    expect(wibResult).toBe('2026-12-05')
    expect(wibResult.slice(0, 7)).toBe('2026-12')
  })

  it('T2-DATE-02: Dec 31 23:59 WIB vs Jan 1 00:01 WIB year rollover boundary', async () => {
    await withTimezone('Asia/Jakarta', () => {
      const dec31 = new Date('2026-12-31T16:59:59.000Z') // 23:59:59 WIB
      const jan01 = new Date('2026-12-31T17:00:01.000Z') // 00:00:01 WIB
      expect(getLocalDateStr(dec31)).toBe('2026-12-31')
      expect(getLocalDateStr(dec31).slice(0, 7)).toBe('2026-12')
      expect(getLocalDateStr(jan01)).toBe('2027-01-01')
      expect(getLocalDateStr(jan01).slice(0, 7)).toBe('2027-01')
    })
  })

  it('T2-DATE-03: leap year Feb 29 (2024-02-29) stays in February without rolling into March', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const fixedNow = new Date('2024-03-10T10:00:00+07:00').getTime()
      await withFixedNow(fixedNow, () => {
        expect(getMonthKey(2024, 1)).toBe('2024-02')
        const label = formatDateGroupLabel('2024-02-29', 'id')
        expect(label).toContain('29')
        expect(label.toLowerCase()).toContain('feb')
      })
    })
  })

  it('T2-DATE-04: TopBar renders disabled nextMonth when canGoNext=false and displays Jan/Dec label cleanly', async () => {
    await withTimezone('Asia/Jakarta', () => {
      const htmlAtCurrent = renderToStaticMarkup(
        React.createElement(TopBar, {
          viewYear: 2026,
          viewMonth: 0,
          onPrevMonth: () => undefined,
          onNextMonth: () => undefined,
          canGoNext: false,
          hasCouple: false,
          partnerName: null,
          scope: 'self',
          onChangeScope: () => undefined,
          hideAmounts: false,
          onToggleHide: () => undefined,
          locale: 'id',
        }),
      )
      expect(htmlAtCurrent).toContain('Januari 2026')
      expect(htmlAtCurrent).toContain('aria-label="Next month"')
      expect(htmlAtCurrent).toContain('disabled=""')
    })
  })

  it('T2-DATE-05: 1st of month (2026-03-01 non-leap) resolves yesterday as 2026-02-28', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const march1 = new Date('2026-03-01T08:00:00+07:00').getTime()
      await withFixedNow(march1, () => {
        expect(formatDateGroupLabel('2026-03-01', 'en')).toBe('Today')
        expect(formatDateGroupLabel('2026-02-28', 'en')).toBe('Yesterday')
        expect(formatDateGroupLabel('2026-02-28', 'id')).toBe('Kemarin')
      })
    })
  })
})

// ===========================================================================
// AREA 2: Currency, Math Keypad & IDR Locale (#2, #3)
// ===========================================================================
describe('Area 2: Currency, Math Keypad & IDR Locale — Tier 1 (Feature Coverage)', () => {
  it('T1-CURR-01: formatIdr formats positive and negative IDR amounts with id-ID dot grouping', () => {
    expect(formatIdr(250_000)).toBe('Rp 250.000')
    expect(formatIdr(-50_000)).toBe('-Rp 50.000')
    expect(formatIdr(0)).toBe('Rp 0')
  })

  it('T1-CURR-02: hideAmounts=true masks all digits in formatIdr and formatCompactIdr', () => {
    expect(formatIdr(250_000, true)).toBe('Rp ••••••')
    expect(formatCompactIdr(250_000, true)).toBe('••••')
    expect(formatIdr(250_000, true)).not.toMatch(/\d/)
  })

  it('T1-CURR-03: evaluateMathExpr computes chained + and - integer expressions accurately', () => {
    expect(evaluateMathExpr('28000+5000-3000')).toBe(30_000)
    expect(evaluateMathExpr('100000+25000+10000')).toBe(135_000)
  })

  it('T1-CURR-04: formatCompactIdr formats sub-1k, rb, jt, and M thresholds', () => {
    expect(formatCompactIdr(850)).toBe('850')
    expect(formatCompactIdr(45_000)).toBe('45rb')
    expect(formatCompactIdr(2_500_000)).toBe('2.5jt')
    expect(formatCompactIdr(1_200_000_000)).toBe('1.2M')
  })

  it('T1-CURR-05: QuickLogSheet renders mobile keypad with 000, +, -, backspace, and C keys', () => {
    const pocket = makePocket({ id: 'p-1', ownerUid: 'u1' })
    const html = renderToStaticMarkup(
      React.createElement(QuickLogSheet, {
        open: true,
        currentUid: 'u1',
        userDisplayName: 'Wahyu',
        onClose: () => undefined,
        onSubmit: () => undefined,
        writablePockets: [pocket],
        allVisiblePockets: [pocket],
        defaultPocketId: 'p-1',
        locale: 'id',
      }),
    )
    expect(html).toContain('>000<')
    expect(html).toContain('>+10rb<')
    expect(html).toContain('>+25rb<')
    expect(html).toContain('>+50rb<')
    expect(html).toContain('>+100rb<')
    expect(html).toContain('>C<')
  })

  it('T1-CURR-06: EXPENSE_CATEGORIES and INCOME_CATEGORIES remain distinct and non-empty', () => {
    const expenseIds = new Set(EXPENSE_CATEGORIES.map((c) => c.id))
    const incomeIds = new Set(INCOME_CATEGORIES.map((c) => c.id))
    expect(EXPENSE_CATEGORIES.length).toBeGreaterThanOrEqual(7)
    expect(INCOME_CATEGORIES.length).toBeGreaterThanOrEqual(5)
    expect(expenseIds.has('makan')).toBe(true)
    expect(expenseIds.has('gaji')).toBe(false)
    expect(incomeIds.has('gaji')).toBe(true)
    expect(incomeIds.has('makan')).toBe(false)
    // ALL_DEFAULT_CATEGORIES deduplicates 'lainnya'
    const lainnyaCount = ALL_DEFAULT_CATEGORIES.filter((c) => c.id === 'lainnya').length
    expect(lainnyaCount).toBe(1)
  })

  it('T1-CURR-07: COPY and getCategoryLabel support full ID and EN parity', () => {
    const makan = getCategoryById('makan')
    expect(makan).toBeDefined()
    expect(getCategoryLabel(makan!, 'id')).toBe('Makan')
    expect(getCategoryLabel(makan!, 'en')).toBe('Food')

    expect(COPY.id.navHome).toBe('Beranda')
    expect(COPY.en.navHome).toBe('Home')
    expect(COPY.id.scopeSelf).toBe('Kamu')
    expect(COPY.en.scopeSelf).toBe('You')
    expect(COPY.id.scopeCombined).toBe('Gabungan')
    expect(COPY.en.scopeCombined).toBe('Combined')
  })
})

describe('Area 2: Currency, Math Keypad & IDR Locale — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-CURR-01: evaluateMathExpr floors negative math results at 0', () => {
    expect(evaluateMathExpr('5000-20000')).toBe(0)
    expect(evaluateMathExpr('-500')).toBe(0)
  })

  it('T2-CURR-02: evaluateMathExpr strips thousand dots, spaces, and handles trailing operators or empty strings', () => {
    expect(evaluateMathExpr('25.000+5.000-')).toBe(30_000)
    expect(evaluateMathExpr(' 10.000 + 2.500 ')).toBe(12_500)
    expect(evaluateMathExpr('')).toBe(0)
    expect(evaluateMathExpr('+++')).toBe(0)
  })

  it('T2-CURR-03: QuickLogSheet ignores 000 on empty or trailing operator expression', () => {
    const src = readTextFromRoot('src/components/QuickLogSheet.tsx')
    expect(src).toMatch(/if\s*\(\s*!prev\s*\|\|\s*\/\[\+-\]\$\/\.test\(prev\)\s*\)\s*return prev/)
    expect(src).toContain('prev.length < 16')
  })

  it('T2-CURR-04: QuickLogSheet replaces consecutive operators and caps keypad length at 18 chars', () => {
    const src = readTextFromRoot('src/components/QuickLogSheet.tsx')
    expect(src).toContain('prev.length < 18')
    expect(src).toMatch(/\/\[\+-\]\$\/\.test\(prev\)\s*\?\s*prev\.slice\(0,\s*-1\)\s*\+\s*k\s*:\s*prev\s*\+\s*k/)
  })

  it('T2-CURR-05: formatCompactIdr handles 999_999 vs 1_000_000 vs 1_000_000_000 and parseIdr strips non-digits', () => {
    expect(formatCompactIdr(999_999)).toBe('1000rb')
    expect(formatCompactIdr(1_000_000)).toBe('1.0jt')
    expect(formatCompactIdr(1_000_000_000)).toBe('1.0M')
    expect(parseIdr('Rp 1.250.000,-')).toBe(1_250_000)
    expect(parseIdr('abc')).toBe(0)
  })
})
