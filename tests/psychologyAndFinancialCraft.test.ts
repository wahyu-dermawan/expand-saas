import { describe, it, expect, beforeEach, vi } from 'vitest'

const batchOps: Array<{
  op: 'set' | 'update' | 'delete'
  path: string
  data?: Record<string, unknown>
}> = []
let batchCommitCount = 0

vi.mock('../src/lib/firebase', () => ({
  isFirebaseConfigured: true,
  app: {},
  auth: {},
  db: { __mockDb: true },
}))

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  doc: (_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
    id: segments[segments.length - 1],
  }),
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
    commit: async () => {
      batchCommitCount += 1
    },
  }),
}))

import {
  BENCHMARK_RATES,
  DEFAULT_PAYDAY_TEMPLATES,
  RUNWAY_MILESTONES,
  SINKING_FUND_TEMPLATES,
  buildDefaultPaydayConfig,
  computeCompoundingPreview,
  computeDailySafeToSpend,
  computeDefaultTargetDate,
  computeFreedomRunway,
  computeMoneyDateRecap,
  computePaydaySplits,
  computeReflectionInsight,
  computeSavingsRate,
  computeSinkingMonthlySetAside,
  isLiquidSavingsPocket,
  isPaydayWindow,
  sanitizePaydayConfig,
  shouldSuggestPaydayRitual,
  validatePaydayAllocations,
} from '../src/lib/financialCraft'
import { addMonthsToDateStr, getPaydayCycleKey, shiftMonthKey } from '../src/lib/date'
import { COPY } from '../src/lib/i18n'
import {
  addTransactionInDb,
  createPocketInDb,
  deleteTransactionInDb,
  executePaydaySplitInDb,
  savePaydayConfigInDb,
  updatePocketInDb,
  updateTransactionInDb,
} from '../src/services/firestoreService'
import {
  makePocket,
  makeTx,
  makeUser,
  readTextFromRoot,
  withTimezone,
} from './helpers/testFixtures'

function extractRuleBlock(rulesSrc: string, headerPattern: RegExp): string {
  const match = headerPattern.exec(rulesSrc)
  if (!match || match.index === undefined) {
    throw new Error(`Rule block not found for pattern: ${headerPattern}`)
  }
  const startIdx = rulesSrc.indexOf('{', match.index + match[0].length)
  if (startIdx === -1) {
    throw new Error(`Opening brace not found for pattern: ${headerPattern}`)
  }
  let depth = 0
  for (let i = startIdx; i < rulesSrc.length; i++) {
    if (rulesSrc[i] === '{') depth++
    else if (rulesSrc[i] === '}') {
      depth--
      if (depth === 0) return rulesSrc.slice(startIdx, i + 1)
    }
  }
  throw new Error(`Unclosed rule block for pattern: ${headerPattern}`)
}

beforeEach(() => {
  batchOps.length = 0
  batchCommitCount = 0
})

function makeTestPocket(overrides: Parameters<typeof makePocket>[0] = {}) {
  const base = makePocket(overrides)
  return {
    ...base,
    ...(overrides.isLiquidSavings !== undefined
      ? { isLiquidSavings: overrides.isLiquidSavings }
      : {}),
    ...(overrides.targetDate !== undefined ? { targetDate: overrides.targetDate } : {}),
    ...(overrides.sinkingTemplateId !== undefined
      ? { sinkingTemplateId: overrides.sinkingTemplateId }
      : {}),
  }
}

function makeTestTx(overrides: Parameters<typeof makeTx>[0] = {}) {
  const base = makeTx(overrides)
  return {
    ...base,
    ...(overrides.reflectionTag !== undefined ? { reflectionTag: overrides.reflectionTag } : {}),
  }
}

// ===========================================================================
// F1: Freedom Runway ("Dana Darurat dalam Bulan")
// ===========================================================================
describe('F1: Freedom Runway — Liquid Savings & Milestone Mapping', () => {
  it('T1-F1-01: isLiquidSavingsPocket defaults wallet->true, budget/goal->false, respects overrides and archived', () => {
    expect(isLiquidSavingsPocket(makePocket({ mode: 'wallet', archived: false }))).toBe(true)
    expect(isLiquidSavingsPocket(makePocket({ mode: 'budget', archived: false }))).toBe(false)
    expect(isLiquidSavingsPocket(makePocket({ mode: 'goal', archived: false }))).toBe(false)

    expect(
      isLiquidSavingsPocket(makeTestPocket({ mode: 'goal', isLiquidSavings: true, archived: false })),
    ).toBe(true)
    expect(
      isLiquidSavingsPocket(makeTestPocket({ mode: 'budget', isLiquidSavings: true, archived: false })),
    ).toBe(true)
    expect(
      isLiquidSavingsPocket(makeTestPocket({ mode: 'wallet', isLiquidSavings: false, archived: false })),
    ).toBe(false)
    expect(
      isLiquidSavingsPocket(makeTestPocket({ mode: 'wallet', isLiquidSavings: true, archived: true })),
    ).toBe(false)
  })

  it('T1-F1-02: computes 3-month average spend and maps milestones 0 -> 1 -> 3 -> 6 -> 12', () => {
    expect(RUNWAY_MILESTONES).toEqual([1, 3, 6, 12])

    const wallet = makePocket({
      id: 'w-main',
      ownerUid: 'u1',
      mode: 'wallet',
      initialBalance: 0,
    })
    const budget = makePocket({
      id: 'b-food',
      ownerUid: 'u1',
      mode: 'budget',
      initialBalance: 0,
      monthlyBudget: 3_000_000,
    })

    // 3 months of expenses: Oct 3M, Nov 2.5M, Dec 3.5M -> avg = 3M/month
    const makeBaseTxs = (balanceTarget: number) => [
      makeTx({
        id: 'inc-seed',
        pocketId: 'w-main',
        type: 'income',
        amount: balanceTarget,
        date: '2026-10-01',
      }),
      makeTx({
        id: 'e-oct',
        pocketId: 'b-food',
        type: 'expense',
        amount: 3_000_000,
        date: '2026-10-10',
      }),
      makeTx({
        id: 'e-nov',
        pocketId: 'b-food',
        type: 'expense',
        amount: 2_500_000,
        date: '2026-11-10',
      }),
      makeTx({
        id: 'e-dec',
        pocketId: 'b-food',
        type: 'expense',
        amount: 3_500_000,
        date: '2026-12-10',
      }),
    ]

    // 1.5M / 3M = 0.5 mos -> currentMilestone: 0, next: 1, need 1.5M
    const r0 = computeFreedomRunway({
      pockets: [wallet, budget],
      transactions: makeBaseTxs(1_500_000),
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(r0.avgMonthlySpend).toBe(3_000_000)
    expect(r0.historyMonthsUsed).toBe(3)
    expect(r0.isPartialHistory).toBe(false)
    expect(r0.runwayMonths).toBe(0.5)
    expect(r0.currentMilestone).toBe(0)
    expect(r0.nextMilestone).toBe(1)
    expect(r0.amountToNextMilestone).toBe(1_500_000)
    expect(r0.dailyBurnRate).toBe(100_000)

    // 3.0M / 3M = 1.0 mos -> currentMilestone: 1, next: 3, need 6M
    const r1 = computeFreedomRunway({
      pockets: [wallet, budget],
      transactions: makeBaseTxs(3_000_000),
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(r1.runwayMonths).toBe(1)
    expect(r1.currentMilestone).toBe(1)
    expect(r1.nextMilestone).toBe(3)
    expect(r1.amountToNextMilestone).toBe(6_000_000)

    // 9.0M / 3M = 3.0 mos -> currentMilestone: 3, next: 6
    const r3 = computeFreedomRunway({
      pockets: [wallet, budget],
      transactions: makeBaseTxs(9_000_000),
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(r3.currentMilestone).toBe(3)
    expect(r3.nextMilestone).toBe(6)

    // 18.0M / 3M = 6.0 mos -> currentMilestone: 6, next: 12
    const r6 = computeFreedomRunway({
      pockets: [wallet, budget],
      transactions: makeBaseTxs(18_000_000),
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(r6.currentMilestone).toBe(6)
    expect(r6.nextMilestone).toBe(12)

    // 36.0M / 3M = 12.0 mos -> currentMilestone: 12, next: null, need 0
    const r12 = computeFreedomRunway({
      pockets: [wallet, budget],
      transactions: makeBaseTxs(36_000_000),
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(r12.runwayMonths).toBe(12)
    expect(r12.currentMilestone).toBe(12)
    expect(r12.nextMilestone).toBeNull()
    expect(r12.amountToNextMilestone).toBe(0)
  })

  it('T2-F1-01: handles zero spend / empty history cleanly (null runway, zero burn rate)', () => {
    const wallet = makePocket({
      id: 'w-main',
      ownerUid: 'u1',
      mode: 'wallet',
      initialBalance: 10_000_000,
    })

    const res = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'inc1', pocketId: 'w-main', type: 'income', amount: 5_000_000, date: '2026-12-01' }),
      ],
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })

    expect(res.liquidSavingsTotal).toBe(15_000_000)
    expect(res.avgMonthlySpend).toBe(0)
    expect(res.historyMonthsUsed).toBe(0)
    expect(res.isPartialHistory).toBe(false)
    expect(res.runwayMonths).toBeNull()
    expect(res.currentMilestone).toBeNull()
    expect(res.nextMilestone).toBeNull()
    expect(res.amountToNextMilestone).toBe(0)
    expect(res.dailyBurnRate).toBe(0)
  })

  it('T2-F1-02: handles <3 months partial history (1 or 2 months denominator) across year wrap', () => {
    const wallet = makePocket({
      id: 'w-main',
      ownerUid: 'u1',
      mode: 'wallet',
      initialBalance: 12_000_000,
    })

    // Only Jan 2026 expense -> denominator 1
    const oneMonth = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'e-jan', pocketId: 'w-main', type: 'expense', amount: 2_000_000, date: '2026-01-05' }),
      ],
      scope: 'self',
      monthKey: '2026-01',
      currentUid: 'u1',
    })
    expect(oneMonth.historyMonthsUsed).toBe(1)
    expect(oneMonth.isPartialHistory).toBe(true)
    expect(oneMonth.avgMonthlySpend).toBe(2_000_000)
    expect(oneMonth.liquidSavingsTotal).toBe(10_000_000)
    expect(oneMonth.runwayMonths).toBe(5)

    // Earliest expense Dec 2025 + Jan 2026 -> window [Nov, Dec, Jan], denominator 2
    const twoMonths = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'e-dec', pocketId: 'w-main', type: 'expense', amount: 3_000_000, date: '2025-12-15' }),
        makeTx({ id: 'e-jan', pocketId: 'w-main', type: 'expense', amount: 1_000_000, date: '2026-01-05' }),
      ],
      scope: 'self',
      monthKey: '2026-01',
      currentUid: 'u1',
    })
    expect(twoMonths.historyMonthsUsed).toBe(2)
    expect(twoMonths.isPartialHistory).toBe(true)
    expect(twoMonths.avgMonthlySpend).toBe(2_000_000)
    expect(twoMonths.liquidSavingsTotal).toBe(8_000_000)
    expect(twoMonths.runwayMonths).toBe(4)

    // Gap month: Oct expense + Dec expense, Nov zero -> earliest is Oct, denominator = 3
    const gapMonth = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'e-oct', pocketId: 'w-main', type: 'expense', amount: 3_000_000, date: '2025-10-10' }),
        makeTx({ id: 'e-dec', pocketId: 'w-main', type: 'expense', amount: 3_000_000, date: '2025-12-10' }),
      ],
      scope: 'self',
      monthKey: '2025-12',
      currentUid: 'u1',
    })
    expect(gapMonth.historyMonthsUsed).toBe(3)
    expect(gapMonth.isPartialHistory).toBe(false)
    expect(gapMonth.avgMonthlySpend).toBe(2_000_000)
  })

  it('T2-F1-03: excludes transfers/income from spend, nets refunds per month (>=0), and isolates scope', () => {
    const myPrivWallet = makePocket({
      id: 'w-my-priv',
      ownerUid: 'u1',
      visibility: 'private',
      mode: 'wallet',
      initialBalance: 6_000_000,
    })
    const partnerPrivWallet = makePocket({
      id: 'w-partner-priv',
      ownerUid: 'u2',
      visibility: 'private',
      mode: 'wallet',
      initialBalance: 50_000_000,
    })
    const partnerReadonlyWallet = makePocket({
      id: 'w-partner-ro',
      ownerUid: 'u2',
      visibility: 'readonly',
      readableUids: ['u2', 'u1'],
      writableUids: ['u2'],
      mode: 'wallet',
      initialBalance: 4_000_000,
    })
    const sharedWallet = makePocket({
      id: 'w-shared',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      mode: 'wallet',
      initialBalance: 2_000_000,
    })
    const negWallet = makePocket({
      id: 'w-neg',
      ownerUid: 'u1',
      visibility: 'private',
      mode: 'wallet',
      initialBalance: -500_000,
    })

    const txs = [
      // Nov: 500k expense - 900k refund => clamped to 0 for Nov
      makeTx({ id: 'e-nov', pocketId: 'w-my-priv', type: 'expense', amount: 500_000, date: '2026-11-10' }),
      makeTx({ id: 'r-nov', pocketId: 'w-my-priv', type: 'refund', amount: 900_000, date: '2026-11-12' }),
      // Dec: 2M expense + transfer out (excluded) + income (excluded)
      makeTx({ id: 'e-dec', pocketId: 'w-my-priv', type: 'expense', amount: 2_000_000, date: '2026-12-05' }),
      makeTx({
        id: 't-dec',
        pocketId: 'w-my-priv',
        type: 'transfer',
        amount: 1_000_000,
        transferGroupId: 'g1',
        transferDirection: 'out',
        date: '2026-12-06',
      }),
      makeTx({ id: 'i-dec', pocketId: 'w-my-priv', type: 'income', amount: 10_000_000, date: '2026-12-07' }),
      // Partner private expense should never leak into u1 self or combined
      makeTx({ id: 'e-p-priv', pocketId: 'w-partner-priv', type: 'expense', amount: 20_000_000, date: '2026-12-05' }),
      // Partner readonly expense
      makeTx({ id: 'e-p-ro', pocketId: 'w-partner-ro', type: 'expense', amount: 1_000_000, date: '2026-12-05' }),
    ]

    const pockets = [myPrivWallet, partnerPrivWallet, partnerReadonlyWallet, sharedWallet, negWallet]

    const selfRunway = computeFreedomRunway({
      pockets,
      transactions: txs,
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    // Self includes w-my-priv (6M + 0.9M - 0.5M - 2M - 1M + 10M = 13.4M) + w-shared (2M) + w-neg (max(0, -0.5M) = 0)
    expect(selfRunway.liquidSavingsTotal).toBe(15_400_000)
    expect(selfRunway.historyMonthsUsed).toBe(2) // Nov & Dec
    expect(selfRunway.avgMonthlySpend).toBe(1_000_000) // (0 + 2M) / 2

    const combinedRunway = computeFreedomRunway({
      pockets,
      transactions: txs,
      scope: 'combined',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    // Combined excludes private pockets -> only w-partner-ro (4M - 1M = 3M) + w-shared (2M) = 5M
    expect(combinedRunway.liquidSavingsTotal).toBe(5_000_000)
    expect(combinedRunway.avgMonthlySpend).toBe(1_000_000)

    const partnerRunway = computeFreedomRunway({
      pockets,
      transactions: txs,
      scope: 'partner',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(partnerRunway.liquidSavingsTotal).toBe(5_000_000)
  })
})

// ===========================================================================
// F2: Aman Jajan Hari Ini (Daily Safe-to-Spend + Room for Error)
// ===========================================================================
describe('F2: Aman Jajan Hari Ini — Live Pace & Same-Day Recalibration', () => {
  it('T1-F2-01: computes on_track daily pace on budget pockets and returns not_budget otherwise', async () => {
    const wallet = makePocket({ id: 'w1', mode: 'wallet', monthlyBudget: null })
    expect(computeDailySafeToSpend(wallet, [], '2026-11', new Date('2026-11-10T12:00:00Z')).status).toBe(
      'not_budget',
    )

    const budget = makePocket({ id: 'b1', mode: 'budget', monthlyBudget: 3_000_000 })
    // Nov has 30 days. On Nov 11 -> remainingDaysInclusive = 20.
    // Prior spend = 1_000_000 -> budgetAtStartOfDay = 2_000_000 -> todayAllowance = 100_000.
    // Today spent = 40_000 <= 100_000 -> remainingBudget = 1_960_000 -> floor(1_960_000 / 20) = 98_000
    const res = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(
        budget,
        [
          makeTx({ id: 'e1', pocketId: 'b1', type: 'expense', amount: 1_000_000, date: '2026-11-05' }),
          makeTx({ id: 'e2', pocketId: 'b1', type: 'expense', amount: 40_000, date: '2026-11-11' }),
        ],
        '2026-11',
        new Date('2026-11-11T05:00:00Z'), // 12:00 WIB
      ),
    )

    expect(res.status).toBe('on_track')
    expect(res.remainingDaysInclusive).toBe(20)
    expect(res.displayRemainingDays).toBe(20)
    expect(res.todayAllowance).toBe(100_000)
    expect(res.todaySpent).toBe(40_000)
    expect(res.todayRemaining).toBe(60_000)
    expect(res.dailySafeToSpend).toBe(98_000)
    expect(res.overspentToday).toBe(false)
  })

  it('T1-F2-02: calmly recalibrates across remainingDaysAfterToday when overspent today', async () => {
    const budget = makePocket({ id: 'b1', mode: 'budget', monthlyBudget: 3_000_000 })
    // Nov 11 (20 days inclusive, 19 days after today).
    // Prior spend = 1_000_000 -> todayAllowance = 100_000.
    // Today spend = 340_000 > 100_000 -> remainingBudget = 1_660_000 > 0.
    // Recalibrated daily = floor(1_660_000 / 19) = 87_368
    const res = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(
        budget,
        [
          makeTx({ id: 'e1', pocketId: 'b1', type: 'expense', amount: 1_000_000, date: '2026-11-05' }),
          makeTx({ id: 'e2', pocketId: 'b1', type: 'expense', amount: 340_000, date: '2026-11-11' }),
        ],
        '2026-11',
        new Date('2026-11-11T05:00:00Z'),
      ),
    )

    expect(res.status).toBe('recalibrated')
    expect(res.overspentToday).toBe(true)
    expect(res.todayRemaining).toBe(0)
    expect(res.remainingDaysInclusive).toBe(20)
    expect(res.displayRemainingDays).toBe(19)
    expect(res.dailySafeToSpend).toBe(87_368)
  })

  it('T2-F2-01: handles over_budget, past_month, future month, and last-day-of-month', async () => {
    const budget = makePocket({ id: 'b1', mode: 'budget', monthlyBudget: 1_000_000 })

    // Over budget
    const over = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(
        budget,
        [makeTx({ id: 'e1', pocketId: 'b1', type: 'expense', amount: 1_200_000, date: '2026-12-03' })],
        '2026-12',
        new Date('2026-12-10T05:00:00Z'),
      ),
    )
    expect(over.status).toBe('over_budget')
    expect(over.dailySafeToSpend).toBe(0)
    expect(over.remainingBudget).toBe(-200_000)

    // Past month
    const past = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(budget, [], '2026-11', new Date('2026-12-10T05:00:00Z')),
    )
    expect(past.status).toBe('past_month')
    expect(past.remainingDaysInclusive).toBe(0)
    expect(past.displayRemainingDays).toBe(0)
    expect(past.dailySafeToSpend).toBe(0)

    // Future month (Feb 2024 leap year = 29 days)
    const futureLeap = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(
        makePocket({ id: 'b2', mode: 'budget', monthlyBudget: 2_900_000 }),
        [],
        '2024-02',
        new Date('2024-01-15T05:00:00Z'),
      ),
    )
    expect(futureLeap.status).toBe('on_track')
    expect(futureLeap.remainingDaysInclusive).toBe(29)
    expect(futureLeap.dailySafeToSpend).toBe(100_000)

    // Last day of Dec (Dec 31): remainingDaysAfterToday === 0 so overspending below monthly cap stays on_track with remainingBudget
    const lastDay = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(
        budget,
        [
          makeTx({ id: 'e-prev', pocketId: 'b1', type: 'expense', amount: 900_000, date: '2026-12-20' }),
          makeTx({ id: 'e-last', pocketId: 'b1', type: 'expense', amount: 60_000, date: '2026-12-31' }),
        ],
        '2026-12',
        new Date('2026-12-31T05:00:00Z'),
      ),
    )
    expect(lastDay.remainingDaysInclusive).toBe(1)
    expect(lastDay.status).toBe('on_track')
    expect(lastDay.dailySafeToSpend).toBe(40_000)
  })

  it('T2-F2-02: respects WIB midnight boundary (00:15 WIB = 17:15 UTC prev day) and today refund netting', async () => {
    const budget = makePocket({ id: 'b1', mode: 'budget', monthlyBudget: 3_100_000 })
    // 2026-02-28T17:15:00Z == 2026-03-01 00:15 WIB (31 days in March)
    const wibDay1 = new Date('2026-02-28T17:15:00Z')

    const res = await withTimezone('Asia/Jakarta', () =>
      computeDailySafeToSpend(
        budget,
        [
          makeTx({ id: 'e-today', pocketId: 'b1', type: 'expense', amount: 250_000, date: '2026-03-01' }),
          makeTx({ id: 'r-today', pocketId: 'b1', type: 'refund', amount: 200_000, date: '2026-03-01' }),
        ],
        '2026-03',
        wibDay1,
      ),
    )

    expect(res.remainingDaysInclusive).toBe(31)
    expect(res.todayAllowance).toBe(100_000)
    expect(res.todaySpent).toBe(50_000) // 250k - 200k refund today
    expect(res.status).toBe('on_track')
    expect(res.overspentToday).toBe(false)
  })
})

// ===========================================================================
// F3: Ritual Gajian (Pay-Yourself-First Split & Atomic Execution)
// ===========================================================================
describe('F3: Ritual Gajian — Payday Window, Validation, Hamilton Splits & Batch Execution', () => {
  it('T1-F3-01: isPaydayWindow and getPaydayCycleKey handle 25th..1st WIB & Dec 31 -> Jan 1 cycle', async () => {
    await withTimezone('Asia/Jakarta', () => {
      // 2025-12-24T16:59:00Z = 2025-12-24 23:59 WIB -> false
      expect(isPaydayWindow(new Date('2025-12-24T16:59:00Z'))).toBe(false)
      // 2025-12-24T17:15:00Z = 2025-12-25 00:15 WIB -> true
      expect(isPaydayWindow(new Date('2025-12-24T17:15:00Z'))).toBe(true)
      expect(isPaydayWindow(new Date('2025-12-31T05:00:00Z'))).toBe(true)
      // 2026-01-01 23:00 WIB -> true
      expect(isPaydayWindow(new Date('2026-01-01T16:00:00Z'))).toBe(true)
      // 2026-01-02 00:15 WIB -> false
      expect(isPaydayWindow(new Date('2026-01-01T17:15:00Z'))).toBe(false)
      expect(isPaydayWindow(new Date('2026-01-15T05:00:00Z'))).toBe(false)

      expect(getPaydayCycleKey('2025-12-25')).toBe('2025-12')
      expect(getPaydayCycleKey('2025-12-31')).toBe('2025-12')
      expect(getPaydayCycleKey('2026-01-01')).toBe('2025-12')
      expect(getPaydayCycleKey('2026-01-02')).toBe('2026-01')
    })

    const userNotDone = makeUser({ uid: 'u1' })
    const userDoneDec = makeUser({
      uid: 'u1',
      settings: {
        lastUsedPocketId: 'p1',
        hideAmounts: false,
        paydayConfig: {
          sourcePocketId: 'p1',
          lastPaydayMonthKey: '2025-12',
          allocations: [],
        },
      },
    })

    await withTimezone('Asia/Jakarta', () => {
      const jan1Wib = new Date('2026-01-01T05:00:00Z')
      expect(shouldSuggestPaydayRitual(userNotDone, jan1Wib)).toBe(true)
      expect(shouldSuggestPaydayRitual(userDoneDec, jan1Wib)).toBe(false)
      expect(shouldSuggestPaydayRitual(userNotDone, new Date('2026-01-10T05:00:00Z'))).toBe(false)
    })
  })

  it('T1-F3-02: buildDefaultPaydayConfig & sanitizePaydayConfig handle 0/1/multi pockets & locked pockets', () => {
    expect(DEFAULT_PAYDAY_TEMPLATES.reduce((s, t) => s + t.pct, 0)).toBe(100)

    // 0 writable pockets
    const emptyCfg = buildDefaultPaydayConfig([], 'u1', 'id')
    expect(emptyCfg.sourcePocketId).toBe('')
    expect(emptyCfg.allocations.every((a) => a.pocketId === '')).toBe(true)

    // 1 writable pocket
    const pMain = makePocket({ id: 'p-main', ownerUid: 'u1', name: 'Dompet Utama', mode: 'wallet' })
    const oneCfg = buildDefaultPaydayConfig([pMain], 'u1', 'en')
    expect(oneCfg.sourcePocketId).toBe('p-main')
    expect(oneCfg.allocations.every((a) => a.pocketId === 'p-main')).toBe(true)

    // Multiple pockets with keyword matching + lockedPocketIds exclusion
    const pFood = makePocket({ id: 'p-food', ownerUid: 'u1', name: 'Makan Harian', mode: 'budget' })
    const pInvest = makePocket({ id: 'p-inv', ownerUid: 'u1', name: 'Invest SBN', mode: 'goal' })
    const pLocked = makePocket({ id: 'p-locked', ownerUid: 'u1', name: 'Jajan Fun', mode: 'budget' })

    const multiCfg = buildDefaultPaydayConfig(
      [pMain, pFood, pInvest, pLocked],
      'u1',
      'id',
      new Set(['p-locked']),
    )
    expect(multiCfg.sourcePocketId).toBe('p-main')
    expect(multiCfg.allocations.find((a) => a.id === 'needs')?.pocketId).toBe('p-food')
    expect(multiCfg.allocations.find((a) => a.id === 'invest')?.pocketId).toBe('p-inv')
    expect(multiCfg.allocations.find((a) => a.id === 'fun')?.pocketId).not.toBe('p-locked')

    // sanitizePaydayConfig cleans archived / unpaired / locked pocket IDs
    const pArchived = makePocket({ id: 'p-arch', ownerUid: 'u1', archived: true })
    const dirtyCfg = {
      sourcePocketId: 'p-arch',
      lastPaydayMonthKey: '2026-11',
      allocations: [
        { id: 'needs', label: 'Kebutuhan', pct: 50, pocketId: 'p-locked' },
        { id: 'emergency', label: 'Darurat', pct: 50, pocketId: 'p-inv' },
      ],
    }
    const cleanCfg = sanitizePaydayConfig(
      dirtyCfg,
      [pMain, pFood, pInvest, pLocked, pArchived],
      'u1',
      'id',
      new Set(['p-locked']),
    )
    expect(cleanCfg.sourcePocketId).toBe('p-main')
    expect(cleanCfg.lastPaydayMonthKey).toBe('2026-11')
    expect(cleanCfg.allocations[0].pocketId).toBe('p-main')
    expect(cleanCfg.allocations[1].pocketId).toBe('p-inv')
  })

  it('T1-F3-03: validatePaydayAllocations & computePaydaySplits enforce 100% and exact Hamilton integer sum', () => {
    expect(validatePaydayAllocations([]).error).toBe('empty')
    expect(
      validatePaydayAllocations([
        { id: 'a', label: 'A', pct: 50.5, pocketId: 'p1' },
        { id: 'b', label: 'B', pct: 49.5, pocketId: 'p2' },
      ]).error,
    ).toBe('invalid_pct')
    expect(
      validatePaydayAllocations([
        { id: 'a', label: 'A', pct: -10, pocketId: 'p1' },
        { id: 'b', label: 'B', pct: 110, pocketId: 'p2' },
      ]).error,
    ).toBe('invalid_pct')
    expect(
      validatePaydayAllocations([
        { id: 'a', label: 'A', pct: 60, pocketId: 'p1' },
        { id: 'b', label: 'B', pct: 30, pocketId: 'p2' },
      ]).error,
    ).toBe('pct_sum')
    expect(
      validatePaydayAllocations([
        { id: 'a', label: 'A', pct: 100, pocketId: '   ' },
      ]).error,
    ).toBe('missing_pocket')
    expect(
      validatePaydayAllocations([
        { id: 'a', label: 'A', pct: 100, pocketId: 'p1' },
        { id: 'b', label: 'B', pct: 0, pocketId: '' },
      ]).valid,
    ).toBe(true)

    // Non-divisible odd salary: 1_000_003 split 33% / 33% / 34%
    const splits = computePaydaySplits(1_000_003, [
      { id: 'a', label: 'A', pct: 33, pocketId: 'p1' },
      { id: 'b', label: 'B', pct: 33, pocketId: 'p2' },
      { id: 'c', label: 'C', pct: 34, pocketId: 'p3' },
    ])
    expect(splits.every((s) => Number.isInteger(s.amount) && s.amount >= 0)).toBe(true)
    expect(splits.reduce((s, r) => s + r.amount, 0)).toBe(1_000_003)

    expect(() =>
      computePaydaySplits(5_000_000, [{ id: 'a', label: 'A', pct: 80, pocketId: 'p1' }]),
    ).toThrow(/Invalid payday allocations/i)
  })

  it('T1-F3-04: executePaydaySplitInDb commits single atomic batch with cross-privacy masking & paydayConfig sync', async () => {
    const user = makeUser({ uid: 'u1', profile: { displayName: 'Wahyu' } })
    const pSource = makePocket({
      id: 'p-src',
      name: 'Rekening Gaji',
      ownerUid: 'u1',
      visibility: 'private',
      readableUids: ['u1'],
      writableUids: ['u1'],
    })
    const pSharedNeeds = makePocket({
      id: 'p-shared-needs',
      name: 'Belanja Rumah',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const pPrivateInvest = makePocket({
      id: 'p-priv-inv',
      name: 'Rekening SBN',
      ownerUid: 'u1',
      visibility: 'private',
      readableUids: ['u1'],
      writableUids: ['u1'],
    })

    const created = await executePaydaySplitInDb(
      user,
      [pSource, pSharedNeeds, pPrivateInvest],
      {
        salaryAmount: 10_000_000,
        sourcePocketId: 'p-src',
        date: '2026-01-01', // Jan 1 -> cycle key '2025-12'
        note: 'Gaji Desember',
        recordSalaryIncome: true,
        allocations: [
          { id: 'needs', label: 'Kebutuhan', pct: 50, pocketId: 'p-shared-needs' },
          { id: 'keep', label: 'Simpan di Sumber', pct: 30, pocketId: 'p-src' },
          { id: 'invest', label: 'Investasi', pct: 20, pocketId: 'p-priv-inv' },
        ],
      },
    )

    expect(batchCommitCount).toBe(1)
    // 1 income + 2 paired transfers (p-src -> p-shared-needs and p-src -> p-priv-inv; p-src->p-src skipped) = 5 txs
    expect(created).toHaveLength(5)
    expect(created[0].type).toBe('income')
    expect(created[0].amount).toBe(10_000_000)

    const sharedInLeg = created.find(
      (t) => t.pocketId === 'p-shared-needs' && t.transferDirection === 'in',
    )!
    expect(sharedInLeg.amount).toBe(5_000_000)
    // Cross-privacy masking: private -> shared hides source pocket name
    expect(sharedInLeg.note).toBe('Transfer dari Wahyu')
    expect(sharedInLeg.counterpartyLabel).toBe('Transfer dari Wahyu')
    expect(sharedInLeg.note).not.toContain('Rekening Gaji')

    const privInLeg = created.find(
      (t) => t.pocketId === 'p-priv-inv' && t.transferDirection === 'in',
    )!
    expect(privInLeg.amount).toBe(2_000_000)
    expect(privInLeg.counterpartyLabel).toBe('Rekening Gaji')

    // User lastUsedPocketId updated, and paydayConfig stored strictly in users/{uid}/private/paydayConfig
    const userUpdate = batchOps.find((o) => o.op === 'update' && o.path === 'users/u1')
    expect(userUpdate?.data).toEqual({ 'settings.lastUsedPocketId': 'p-src' })

    const cfgSet = batchOps.find(
      (o) => o.op === 'set' && o.path === 'users/u1/private/paydayConfig',
    )
    expect(cfgSet?.data?.lastPaydayMonthKey).toBe('2025-12')
    expect(cfgSet?.data?.sourcePocketId).toBe('p-src')

    // savePaydayConfigInDb also targets private/paydayConfig
    batchOps.length = 0
    await savePaydayConfigInDb('u1', {
      sourcePocketId: 'p-src',
      lastPaydayMonthKey: null,
      allocations: [{ id: 'a', label: 'All', pct: 100, pocketId: 'p-src' }],
    })
    expect(batchOps[0].path).toBe('users/u1/private/paydayConfig')
  })

  it('T2-F3-01: executePaydaySplitInDb rejects invalid date, <=0 salary, archived/unwritable pockets without committing', async () => {
    const user = makeUser({ uid: 'u1' })
    const pSource = makePocket({ id: 'p-src', ownerUid: 'u1', writableUids: ['u1'] })
    const pReadOnlyPartner = makePocket({
      id: 'p-ro',
      ownerUid: 'u2',
      visibility: 'readonly',
      readableUids: ['u2', 'u1'],
      writableUids: ['u2'],
    })

    await expect(
      executePaydaySplitInDb(user, [pSource], {
        salaryAmount: 5_000_000,
        sourcePocketId: 'p-src',
        date: '01-12-2026',
        recordSalaryIncome: true,
        allocations: [{ id: 'a', label: 'All', pct: 100, pocketId: 'p-src' }],
      }),
    ).rejects.toThrow(/Invalid payday date/i)

    await expect(
      executePaydaySplitInDb(user, [pSource], {
        salaryAmount: 0,
        sourcePocketId: 'p-src',
        date: '2026-12-25',
        recordSalaryIncome: true,
        allocations: [{ id: 'a', label: 'All', pct: 100, pocketId: 'p-src' }],
      }),
    ).rejects.toThrow(/Salary amount/i)

    await expect(
      executePaydaySplitInDb(user, [pSource, pReadOnlyPartner], {
        salaryAmount: 5_000_000,
        sourcePocketId: 'p-src',
        date: '2026-12-25',
        recordSalaryIncome: true,
        allocations: [{ id: 'a', label: 'All', pct: 100, pocketId: 'p-ro' }],
      }),
    ).rejects.toThrow(/not writable/i)

    expect(batchCommitCount).toBe(0)
  })
})

// ===========================================================================
// F4: Savings Rate + "Kalau Konsisten" Compounding Preview
// ===========================================================================
describe('F4: Savings Rate & 1/3/5-Year Compounding Preview (5% RDPU / 6% SBN)', () => {
  it('T1-F4-01: computeSavingsRate classifies all 5 tiers cleanly', () => {
    expect(computeSavingsRate(0, 500_000)).toEqual({
      income: 0,
      spend: 500_000,
      netSavings: -500_000,
      savingsRatePct: null,
      tier: 'no_income',
    })
    expect(computeSavingsRate(5_000_000, 6_000_000)).toMatchObject({
      netSavings: -1_000_000,
      savingsRatePct: -20,
      tier: 'negative',
    })
    expect(computeSavingsRate(10_000_000, 9_500_000)).toMatchObject({
      savingsRatePct: 5,
      tier: 'building',
    })
    expect(computeSavingsRate(10_000_000, 8_500_000)).toMatchObject({
      savingsRatePct: 15,
      tier: 'steady',
    })
    expect(computeSavingsRate(10_000_000, 7_000_000)).toMatchObject({
      savingsRatePct: 30,
      tier: 'strong',
    })
  })

  it('T1-F4-02: computeCompoundingPreview projects 1/3/5-year FV and yield at 5% RDPU & 6% SBN', () => {
    expect(BENCHMARK_RATES.RDPU).toBe(0.05)
    expect(BENCHMARK_RATES.SBN).toBe(0.06)

    const rdpu = computeCompoundingPreview(2_000_000, BENCHMARK_RATES.RDPU)
    const sbn = computeCompoundingPreview(2_000_000, BENCHMARK_RATES.SBN)

    expect(rdpu.hasPositiveSavings).toBe(true)
    expect(rdpu.horizons.map((h) => h.years)).toEqual([1, 3, 5])
    expect(rdpu.horizons[0].principal).toBe(24_000_000)
    expect(rdpu.horizons[1].principal).toBe(72_000_000)
    expect(rdpu.horizons[2].principal).toBe(120_000_000)

    // Exact compounding formula check for 6% SBN 5 years (60 months)
    const r = 0.06 / 12
    const expectedSbn5Yr = Math.round(2_000_000 * ((Math.pow(1 + r, 60) - 1) / r))
    expect(sbn.horizons[2].futureValue).toBe(expectedSbn5Yr)
    expect(sbn.horizons[2].estimatedYield).toBe(expectedSbn5Yr - 120_000_000)
    expect(sbn.horizons[2].futureValue).toBeGreaterThan(rdpu.horizons[2].futureValue)
  })

  it('T2-F4-01: computeCompoundingPreview returns zeroed horizons for 0 or negative monthly savings', () => {
    for (const val of [0, -1_500_000]) {
      const res = computeCompoundingPreview(val, BENCHMARK_RATES.SBN)
      expect(res.hasPositiveSavings).toBe(false)
      expect(res.monthlyContribution).toBe(0)
      expect(res.horizons).toHaveLength(3)
      for (const h of res.horizons) {
        expect(h.principal).toBe(0)
        expect(h.futureValue).toBe(0)
        expect(h.estimatedYield).toBe(0)
      }
    }
  })
})

// ===========================================================================
// F5: Indonesian Sinking Fund Templates (Anti-Paylater)
// ===========================================================================
describe('F5: Indonesian Sinking Fund Templates & Monthly Set-Aside', () => {
  it('T1-F5-01: provides all 6 Indonesian templates with valid bilingual metadata', () => {
    expect(SINKING_FUND_TEMPLATES.map((t) => t.id)).toEqual([
      'lebaran',
      'pajak_stnk',
      'kondangan',
      'qurban',
      'servis',
      'tahun_ajaran',
    ])
    for (const tpl of SINKING_FUND_TEMPLATES) {
      expect(tpl.nameId.trim().length).toBeGreaterThan(0)
      expect(tpl.nameEn.trim().length).toBeGreaterThan(0)
      expect(tpl.subtitleId.trim().length).toBeGreaterThan(0)
      expect(tpl.subtitleEn.trim().length).toBeGreaterThan(0)
      expect(tpl.defaultTargetIdr).toBeGreaterThan(0)
      expect(tpl.defaultMonthsAhead).toBeGreaterThan(0)
    }
  })

  it('T1-F5-02: computeDefaultTargetDate clamps month-end WIB dates cleanly (leap & non-leap Feb)', async () => {
    await withTimezone('Asia/Jakarta', () => {
      expect(addMonthsToDateStr('2025-01-31', 1)).toBe('2025-02-28')
      expect(addMonthsToDateStr('2024-01-31', 1)).toBe('2024-02-29')
      expect(addMonthsToDateStr('2026-01-31', 12)).toBe('2027-01-31')
      expect(shiftMonthKey('2026-01', -1)).toBe('2025-12')

      expect(computeDefaultTargetDate(6, new Date('2026-06-15T05:00:00Z'))).toBe('2026-12-15')
    })
  })

  it('T1-F5-03: computeSinkingMonthlySetAside calculates ceil(remaining / months) and edge cases', async () => {
    const ref = new Date('2026-06-10T05:00:00Z') // 2026-06-10 WIB

    const res = await withTimezone('Asia/Jakarta', () =>
      computeSinkingMonthlySetAside({
        targetAmount: 5_000_000,
        currentBalance: 1_400_000,
        targetDate: '2026-12-10', // 6 months
        referenceDate: ref,
      }),
    )
    expect(res).toEqual({
      remainingAmount: 3_600_000,
      monthsRemaining: 6,
      monthlySetAside: 600_000,
      isGoalReached: false,
      isPastDue: false,
    })

    // Partial extra day bumps monthsRemaining by 1 and uses Math.ceil
    const roundedUp = await withTimezone('Asia/Jakarta', () =>
      computeSinkingMonthlySetAside({
        targetAmount: 1_000_000,
        currentBalance: 0,
        targetDate: '2026-08-20', // 2 + 1 = 3 months
        referenceDate: ref,
      }),
    )
    expect(roundedUp.monthsRemaining).toBe(3)
    expect(roundedUp.monthlySetAside).toBe(333_334)

    // Goal reached
    expect(
      computeSinkingMonthlySetAside({
        targetAmount: 2_000_000,
        currentBalance: 2_500_000,
        targetDate: '2026-12-10',
        referenceDate: ref,
      }),
    ).toEqual({
      remainingAmount: 0,
      monthsRemaining: 0,
      monthlySetAside: 0,
      isGoalReached: true,
      isPastDue: false,
    })

    // Past due clamps monthsRemaining to 1
    const pastDue = await withTimezone('Asia/Jakarta', () =>
      computeSinkingMonthlySetAside({
        targetAmount: 1_200_000,
        currentBalance: 200_000,
        targetDate: '2026-03-01',
        referenceDate: ref,
      }),
    )
    expect(pastDue.isPastDue).toBe(true)
    expect(pastDue.monthsRemaining).toBe(1)
    expect(pastDue.monthlySetAside).toBe(1_000_000)

    // Missing targetDate or invalid targetAmount
    expect(
      computeSinkingMonthlySetAside({
        targetAmount: 1_200_000,
        currentBalance: 200_000,
        targetDate: null,
        referenceDate: ref,
      }),
    ).toEqual({
      remainingAmount: 1_000_000,
      monthsRemaining: null,
      monthlySetAside: null,
      isGoalReached: false,
      isPastDue: false,
    })

    expect(
      computeSinkingMonthlySetAside({
        targetAmount: null,
        currentBalance: 0,
        targetDate: '2026-12-10',
        referenceDate: ref,
      }),
    ).toEqual({
      remainingAmount: 0,
      monthsRemaining: null,
      monthlySetAside: null,
      isGoalReached: false,
      isPastDue: false,
    })
  })

  it('T2-F5-01: createPocketInDb & updatePocketInDb normalize optional F1/F5 fields to null (never undefined)', async () => {
    const user = makeUser({ uid: 'u1' })
    await createPocketInDb(user, {
      name: 'Lebaran & Mudik',
      icon: '🌙',
      color: '#0F766E',
      mode: 'goal',
      visibility: 'private',
      initialBalance: 0,
      monthlyBudget: null,
      targetAmount: 5_000_000,
      archived: false,
      targetDate: '   ',
    })

    const createdPocket = batchOps.find((o) => o.op === 'set' && o.path.startsWith('pockets/'))!.data!
    expect(createdPocket.isLiquidSavings).toBeNull()
    expect(createdPocket.targetDate).toBeNull()
    expect(createdPocket.sinkingTemplateId).toBeNull()

    batchOps.length = 0
    await updatePocketInDb(user, makePocket({ id: 'p1', ownerUid: 'u1' }), {
      isLiquidSavings: true,
      targetDate: '',
      sinkingTemplateId: 'lebaran',
    })
    const updatedPocket = batchOps.find((o) => o.op === 'update' && o.path === 'pockets/p1')!.data!
    expect(updatedPocket.isLiquidSavings).toBe(true)
    expect(updatedPocket.targetDate).toBeNull()
    expect(updatedPocket.sinkingTemplateId).toBe('lebaran')
  })
})

// ===========================================================================
// F6: Reflection Tag & Owner-Only Privacy Rules
// ===========================================================================
describe('F6: Reflection Tag, Private Monthly Insight & Firestore Owner-Only Isolation', () => {
  it('T1-F6-01: computeReflectionInsight counts tags, excludes partner tags, and maps impulsif to runway days', () => {
    const txs = [
      makeTestTx({
        id: 't1',
        createdByUid: 'u1',
        type: 'expense',
        amount: 300_000,
        date: '2026-12-02',
        reflectionTag: 'puas',
      }),
      makeTestTx({
        id: 't2',
        createdByUid: 'u1',
        type: 'expense',
        amount: 150_000,
        date: '2026-12-03',
        reflectionTag: 'biasa',
      }),
      makeTestTx({
        id: 't3',
        createdByUid: 'u1',
        type: 'expense',
        amount: 450_000,
        date: '2026-12-04',
        reflectionTag: 'impulsif',
      }),
      // Partner's tagged expense on shared pocket MUST NEVER leak into u1's insight
      makeTestTx({
        id: 't-partner',
        createdByUid: 'u2',
        type: 'expense',
        amount: 9_000_000,
        date: '2026-12-04',
        reflectionTag: 'impulsif',
      }),
      // Non-expense or wrong month ignored
      makeTestTx({
        id: 't-inc',
        createdByUid: 'u1',
        type: 'income',
        amount: 5_000_000,
        date: '2026-12-01',
        reflectionTag: 'impulsif',
      }),
      makeTestTx({
        id: 't-nov',
        createdByUid: 'u1',
        type: 'expense',
        amount: 600_000,
        date: '2026-11-28',
        reflectionTag: 'impulsif',
      }),
    ]

    // avgMonthlySpend = 3_000_000 -> dailySpendBaseline = 100_000 -> 450_000 / 100_000 = 4.5 days
    const insight = computeReflectionInsight({
      transactions: txs,
      monthKey: '2026-12',
      currentUid: 'u1',
      avgMonthlySpend: 3_000_000,
    })

    expect(insight).toEqual({
      puasCount: 1,
      puasAmount: 300_000,
      biasaCount: 1,
      biasaAmount: 150_000,
      impulsifCount: 1,
      impulsifAmount: 450_000,
      taggedCount: 3,
      dailySpendBaseline: 100_000,
      impulsifRunwayDays: 4.5,
    })

    // Zero impulsif -> 0 days
    const noImpulsif = computeReflectionInsight({
      transactions: [txs[0]],
      monthKey: '2026-12',
      currentUid: 'u1',
      avgMonthlySpend: 0, // falls back to ownMonthExpenseTotal / 30 = 10_000
    })
    expect(noImpulsif.impulsifRunwayDays).toBe(0)
    expect(noImpulsif.dailySpendBaseline).toBe(10_000)

    // Empty transactions -> 0 baseline, 0 days
    const empty = computeReflectionInsight({
      transactions: [],
      monthKey: '2026-12',
      currentUid: 'u1',
      avgMonthlySpend: 0,
    })
    expect(empty.taggedCount).toBe(0)
    expect(empty.dailySpendBaseline).toBe(0)
    expect(empty.impulsifRunwayDays).toBe(0)
  })

  it('T1-F6-02: add/update/deleteTransactionInDb store reflections ONLY in users/{uid}/reflections/{txId}, never on transactions/{txId}', async () => {
    const user = makeUser({ uid: 'u1' })
    const partner = makeUser({ uid: 'u2' })
    const sharedPocket = makePocket({
      id: 'p-shared',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })

    // 1. Add expense with reflectionTag
    await addTransactionInDb(user, [sharedPocket], {
      type: 'expense',
      amount: 120_000,
      pocketId: 'p-shared',
      categoryId: 'hiburan',
      note: 'Beli gadget',
      date: '2026-12-04',
      reflectionTag: 'impulsif',
    })

    const txSet = batchOps.find((o) => o.op === 'set' && o.path.startsWith('transactions/'))!
    const reflSet = batchOps.find((o) => o.op === 'set' && o.path.startsWith('users/u1/reflections/'))!
    expect(txSet.data).not.toHaveProperty('reflectionTag')
    expect(reflSet).toBeDefined()
    expect(reflSet.data?.tag).toBe('impulsif')
    expect(reflSet.path).toBe(`users/u1/reflections/${txSet.data!.id}`)

    // 2. Partner editing shared transaction does NOT touch u1's reflection or write reflectionTag
    batchOps.length = 0
    const createdTx = makeTx({
      id: String(txSet.data!.id),
      pocketId: 'p-shared',
      type: 'expense',
      amount: 120_000,
      createdByUid: 'u1',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    await updateTransactionInDb(
      partner,
      [sharedPocket],
      createdTx,
      {
        type: 'expense',
        amount: 130_000,
        pocketId: 'p-shared',
        categoryId: 'hiburan',
        note: 'Beli gadget',
        date: '2026-12-04',
        reflectionTag: 'puas',
      },
      [createdTx],
    )
    expect(batchOps.some((o) => o.path.includes('/reflections/'))).toBe(false)

    // 3. Creator clearing reflectionTag (null) deletes private reflection doc
    batchOps.length = 0
    await updateTransactionInDb(
      user,
      [sharedPocket],
      createdTx,
      {
        type: 'expense',
        amount: 120_000,
        pocketId: 'p-shared',
        categoryId: 'hiburan',
        note: 'Beli gadget',
        date: '2026-12-04',
        reflectionTag: null,
      },
      [createdTx],
    )
    expect(
      batchOps.some((o) => o.op === 'delete' && o.path === `users/u1/reflections/${createdTx.id}`),
    ).toBe(true)

    // 4. Deleting transaction cascades delete to users/{uid}/reflections/{txId} for creator only
    batchOps.length = 0
    await deleteTransactionInDb(createdTx, [createdTx], 'u1')
    expect(
      batchOps.some((o) => o.op === 'delete' && o.path === `users/u1/reflections/${createdTx.id}`),
    ).toBe(true)
  })

  it('T1-F6-03: firestore.rules isolates reflections & paydayConfig to owner and forbids reflectionTag on transactions', () => {
    const rulesSrc = readTextFromRoot('firestore.rules')

    const reflectionsBlock = extractRuleBlock(
      rulesSrc,
      /match\s+\/users\/\{userId\}\/reflections\/\{txId\}/,
    )
    expect(reflectionsBlock).toMatch(/allow\s+read:\s*if\s+isOwner\(userId\)/)
    expect(reflectionsBlock).toMatch(/allow\s+create,\s*update:\s*if\s+isOwner\(userId\)/)
    expect(reflectionsBlock).toMatch(/allow\s+delete:\s*if\s+isOwner\(userId\)/)
    expect(reflectionsBlock).toContain('isValidReflectionDoc(request.resource.data, txId)')

    const reflectionValidator = extractRuleBlock(
      rulesSrc,
      /function\s+isValidReflectionDoc\s*\(data,\s*txId\)/,
    )
    expect(reflectionValidator).toContain("data.tag in ['puas', 'biasa', 'impulsif']")
    expect(reflectionValidator).toContain('data.txId == txId')

    const privateBlock = extractRuleBlock(
      rulesSrc,
      /match\s+\/users\/\{userId\}\/private\/\{docId\}/,
    )
    expect(privateBlock).toMatch(/allow\s+read:\s*if\s+isOwner\(userId\)/)
    expect(privateBlock).toContain("docId == 'paydayConfig'")

    const txValidator = extractRuleBlock(rulesSrc, /function\s+isValidTransaction\s*\(data\)/)
    expect(txValidator).not.toContain('reflectionTag')

    const settingsValidator = extractRuleBlock(
      rulesSrc,
      /function\s+isValidUserSettings\s*\(settings\)/,
    )
    expect(settingsValidator).not.toContain('paydayConfig')

    const pocketValidator = extractRuleBlock(rulesSrc, /function\s+isValidPocket\s*\(data\)/)
    expect(pocketValidator).toContain('isLiquidSavings')
    expect(pocketValidator).toContain('targetDate')
    expect(pocketValidator).toContain('sinkingTemplateId')
  })
})

// ===========================================================================
// F7: Couple Mode 5-Minute Money Date & Private Jajan Pocket
// ===========================================================================
describe('F7: Couple Mode 5-Minute Money Date Recap & Private Jajan Separation', () => {
  it('T1-F7-01: returns null when user is unpaired', () => {
    const solo = makeUser({ uid: 'u1', couple: { coupleId: null } })
    expect(
      computeMoneyDateRecap({
        user: solo,
        pockets: [makePocket({ id: 'p1', ownerUid: 'u1' })],
        transactions: [],
        monthKey: '2026-12',
      }),
    ).toBeNull()
  })

  it('T1-F7-02: computes Combined Savings Rate (excluding private pockets), Nearest Shared Goal, 1 Big Shift & Private Jajan', () => {
    const pairedUser = makeUser({
      uid: 'u1',
      couple: { coupleId: 'cpl-1', partnerUid: 'u2', partnerName: 'Pasangan' },
    })

    const myPrivateJajan = makePocket({
      id: 'p-my-jajan',
      ownerUid: 'u1',
      name: 'Jajan Pribadi',
      mode: 'budget',
      visibility: 'private',
      readableUids: ['u1'],
      writableUids: ['u1'],
      monthlyBudget: 500_000,
      createdAt: 100,
    })
    const partnerPrivate = makePocket({
      id: 'p-partner-priv',
      ownerUid: 'u2',
      name: 'Rahasia Pasangan',
      mode: 'budget',
      visibility: 'private',
      readableUids: ['u2'],
      writableUids: ['u2'],
      monthlyBudget: 1_000_000,
      createdAt: 100,
    })
    const sharedHouse = makePocket({
      id: 'p-shared-house',
      ownerUid: 'u1',
      coupleId: 'cpl-1',
      name: 'Rumah Tangga',
      mode: 'wallet',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      initialBalance: 0,
      createdAt: 200,
    })
    const goalFar = makePocket({
      id: 'g-far',
      ownerUid: 'u1',
      coupleId: 'cpl-1',
      name: 'Beli Mobil',
      mode: 'goal',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      initialBalance: 10_000_000,
      targetAmount: 100_000_000, // 10%
      createdAt: 300,
    })
    const goalNear = makePocket({
      id: 'g-near',
      ownerUid: 'u2',
      coupleId: 'cpl-1',
      name: 'Dana Liburan',
      mode: 'goal',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      initialBalance: 8_000_000,
      targetAmount: 10_000_000, // 80%
      createdAt: 400,
    })
    const goalCompleted = makePocket({
      id: 'g-done',
      ownerUid: 'u1',
      coupleId: 'cpl-1',
      name: 'DP Laptop',
      mode: 'goal',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      initialBalance: 5_000_000,
      targetAmount: 5_000_000, // 100% -> incomplete goals take precedence
      createdAt: 500,
    })

    const txs = [
      // Private transactions (MUST be excluded from Combined metrics)
      makeTx({ id: 'priv-inc', pocketId: 'p-my-jajan', type: 'income', amount: 50_000_000, date: '2026-12-01' }),
      makeTx({ id: 'priv-exp', pocketId: 'p-my-jajan', type: 'expense', amount: 150_000, date: '2026-12-03' }),
      makeTx({ id: 'p2-exp', pocketId: 'p-partner-priv', type: 'expense', amount: 9_000_000, date: '2026-12-03' }),
      // Shared month income: 10_000_000
      makeTx({ id: 'sh-inc', pocketId: 'p-shared-house', type: 'income', amount: 10_000_000, date: '2026-12-01' }),
      // Nov shared expenses: Makan = 2_000_000, Transport = 500_000
      makeTx({ id: 'nov-makan', pocketId: 'p-shared-house', type: 'expense', amount: 2_000_000, categoryId: 'makan', date: '2026-11-10' }),
      makeTx({ id: 'nov-trp', pocketId: 'p-shared-house', type: 'expense', amount: 500_000, categoryId: 'transport', date: '2026-11-11' }),
      // Dec shared expenses: Makan = 3_500_000 - 500_000 refund = 3_000_000 (+1M), Transport = 2_500_000 (+2M -> Biggest Shift!)
      makeTx({ id: 'dec-makan', pocketId: 'p-shared-house', type: 'expense', amount: 3_500_000, categoryId: 'makan', date: '2026-12-05' }),
      makeTx({ id: 'dec-makan-ref', pocketId: 'p-shared-house', type: 'refund', amount: 500_000, categoryId: 'makan', date: '2026-12-06' }),
      makeTx({ id: 'dec-trp', pocketId: 'p-shared-house', type: 'expense', amount: 2_500_000, categoryId: 'transport', date: '2026-12-07' }),
    ]

    const recap = computeMoneyDateRecap({
      user: pairedUser,
      pockets: [myPrivateJajan, partnerPrivate, sharedHouse, goalFar, goalNear, goalCompleted],
      transactions: txs,
      monthKey: '2026-12',
    })!

    expect(recap).not.toBeNull()
    expect(recap.combinedIncome).toBe(10_000_000)
    expect(recap.combinedSpend).toBe(5_500_000) // (3.5M - 0.5M) + 2.5M
    expect(recap.combinedSavingsRate.savingsRatePct).toBe(45)
    expect(recap.combinedSavingsRate.tier).toBe('strong')

    expect(recap.nearestSharedGoal?.pocketId).toBe('g-near')
    expect(recap.nearestSharedGoal?.progressPct).toBe(80)
    expect(recap.nearestSharedGoal?.remainingAmount).toBe(2_000_000)

    expect(recap.bigShift).toEqual({
      kind: 'category',
      categoryId: 'transport',
      deltaAmount: 2_000_000,
      pctChange: 400,
      direction: 'up',
    })

    // Private Jajan only includes u1's private pockets, never u2's
    expect(recap.myPrivateJajanPockets).toHaveLength(1)
    expect(recap.myPrivateJajanPockets[0].pocket.id).toBe('p-my-jajan')
    expect(recap.myPrivateJajanPockets[0].monthExpense).toBe(150_000)
  })

  it('T2-F7-01: handles downward Big Shift, new category (null pct), no shift (flat), and Nearest Goal tie-breaking', () => {
    const pairedUser = makeUser({
      uid: 'u1',
      couple: { coupleId: 'cpl-1', partnerUid: 'u2' },
    })
    const shared = makePocket({
      id: 'p-sh',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const g1 = makePocket({
      id: 'g-1',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      mode: 'goal',
      initialBalance: 1_000_000,
      targetAmount: 2_000_000, // 50%, rem 1M
      createdAt: 200,
    })
    const g2 = makePocket({
      id: 'g-2',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
      mode: 'goal',
      initialBalance: 500_000,
      targetAmount: 1_000_000, // 50%, rem 500k -> wins tie-break!
      createdAt: 300,
    })

    // Downward shift
    const downRecap = computeMoneyDateRecap({
      user: pairedUser,
      pockets: [shared, g1, g2],
      transactions: [
        makeTx({ id: 'p-1', pocketId: 'p-sh', type: 'expense', amount: 2_000_000, categoryId: 'belanja', date: '2026-11-10' }),
        makeTx({ id: 'c-1', pocketId: 'p-sh', type: 'expense', amount: 500_000, categoryId: 'belanja', date: '2026-12-10' }),
      ],
      monthKey: '2026-12',
    })!
    expect(downRecap.nearestSharedGoal?.pocketId).toBe('g-2')
    expect(downRecap.bigShift).toEqual({
      kind: 'category',
      categoryId: 'belanja',
      deltaAmount: -1_500_000,
      pctChange: -75,
      direction: 'down',
    })

    // Flat (no shift)
    const flatRecap = computeMoneyDateRecap({
      user: pairedUser,
      pockets: [shared],
      transactions: [
        makeTx({ id: 'p-1', pocketId: 'p-sh', type: 'expense', amount: 500_000, categoryId: 'makan', date: '2026-11-10' }),
        makeTx({ id: 'c-1', pocketId: 'p-sh', type: 'expense', amount: 500_000, categoryId: 'makan', date: '2026-12-10' }),
      ],
      monthKey: '2026-12',
    })!
    expect(flatRecap.bigShift).toEqual({
      kind: 'none',
      categoryId: null,
      deltaAmount: 0,
      pctChange: null,
      direction: 'flat',
    })
    expect(flatRecap.nearestSharedGoal).toBeNull()
  })
})

// ===========================================================================
// i18n ID/EN Completeness & Consumer Copy Hygiene
// ===========================================================================
describe('i18n ID/EN Completeness & Consumer Copy Hygiene (F1–F7)', () => {
  const NEW_FEATURE_KEYS = [
    'runwayTitle',
    'runwaySubtitle',
    'runwayMonthsUnit',
    'runwayLiquidLabel',
    'runwayAvgSpendLabel',
    'runwayNoSpendHint',
    'runwayReachedAll',
    'runwayNextGoalPrefix',
    'safePrefix',
    'perDaySuffix',
    'daysLeftLabel',
    'recalibratedPrefix',
    'todayLeftLabel',
    'capReachedLabel',
    'ritualTitle',
    'ritualSubtitle',
    'ritualBannerTitle',
    'ritualBannerCta',
    'ritualSalaryLabel',
    'ritualSourcePocketLabel',
    'ritualRecordIncomeLabel',
    'ritualSplitHeading',
    'ritualTotalPctLabel',
    'ritualPctError',
    'ritualExecuteCta',
    'ritualSuccessToast',
    'savingsRateLabel',
    'compoundingTitle',
    'compoundingSubtitle',
    'compoundingZeroHint',
    'compoundingYear1',
    'compoundingYear3',
    'compoundingYear5',
    'compoundingYieldLabel',
    'sinkingTitle',
    'sinkingSubtitle',
    'sinkingSetAsidePrefix',
    'sinkingMonthsLeftSuffix',
    'sinkingTargetDateLabel',
    'sinkingGoalReached',
    'reflectionLabel',
    'reflectionPuas',
    'reflectionBiasa',
    'reflectionImpulsif',
    'reflectionCardTitle',
    'reflectionPrivateBadge',
    'reflectionImpulsifDaysPrefix',
    'reflectionImpulsifDaysSuffix',
    'reflectionZeroImpulsif',
    'moneyDateTitle',
    'moneyDateSubtitle',
    'moneyDateCombinedRate',
    'moneyDateNearestGoal',
    'moneyDateNoSharedGoal',
    'moneyDateBigShift',
    'moneyDateNoShift',
    'moneyDatePrivateJajanTitle',
    'moneyDatePrivateJajanHint',
    'moneyDateCreatePrivateJajan',
  ] as const

  it('T1-I18N-01: all F1–F7 copy keys exist in both COPY.id and COPY.en, are non-empty, and contain no dev jargon', () => {
    const devJargon = /\b(Firestore|ACL|Multi-tenant|readableUids|writableUids|paydayConfig|reflections)\b|\.env/i
    for (const key of NEW_FEATURE_KEYS) {
      const idVal = COPY.id[key]
      const enVal = COPY.en[key]
      expect(typeof idVal, `Missing COPY.id.${key}`).toBe('string')
      expect(typeof enVal, `Missing COPY.en.${key}`).toBe('string')
      expect(idVal.trim().length, `Empty COPY.id.${key}`).toBeGreaterThan(0)
      expect(enVal.trim().length, `Empty COPY.en.${key}`).toBeGreaterThan(0)
      expect(idVal, `Dev jargon in COPY.id.${key}`).not.toMatch(devJargon)
      expect(enVal, `Dev jargon in COPY.en.${key}`).not.toMatch(devJargon)
    }

    // Spot-check bilingual differentiation
    expect(COPY.id.reflectionPuas).not.toBe(COPY.en.reflectionPuas)
    expect(COPY.id.ritualTitle).not.toBe(COPY.en.ritualTitle)
    expect(COPY.id.compoundingTitle).not.toBe(COPY.en.compoundingTitle)
    expect(COPY.id.safePrefix).not.toBe(COPY.en.safePrefix)
  })
})
