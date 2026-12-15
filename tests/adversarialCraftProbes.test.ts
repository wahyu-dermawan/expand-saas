import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import fs from 'node:fs'
import path from 'node:path'

import {
  BENCHMARK_RATES,
  SINKING_FUND_TEMPLATES,
  buildDefaultPaydayConfig,
  computeCompoundingPreview,
  computeDailySafeToSpend,
  computeFreedomRunway,
  computeMoneyDateRecap,
  computePaydaySplits,
  computeReflectionInsight,
  computeSavingsRate,
  computeSinkingMonthlySetAside,
  isLiquidSavingsPocket,
  sanitizePaydayConfig,
} from '../src/lib/financialCraft'
import { addMonthsToDateStr, getPaydayCycleKey } from '../src/lib/date'
import { ALL_DEFAULT_CATEGORIES } from '../src/lib/i18n'
import FreedomRunwayCard from '../src/components/FreedomRunwayCard'
import MoneyDateCard from '../src/components/MoneyDateCard'
import ReflectionInsightCard from '../src/components/ReflectionInsightCard'
import RitualGajianModal from '../src/components/RitualGajianModal'
import SavingsCompoundingCard from '../src/components/SavingsCompoundingCard'
import SinkingFundTemplates from '../src/components/SinkingFundTemplates'
import BerandaPage from '../src/pages/BerandaPage'
import PocketPage from '../src/pages/PocketPage'
import RingkasanPage from '../src/pages/RingkasanPage'
import {
  ensureBrowserGlobalsForSsr,
  makePocket as baseMakePocket,
  makeTx as baseMakeTx,
  makeUser,
  withFixedNow,
  withTimezone,
} from './helpers/testFixtures'
import type { Pocket, Transaction } from '../src/types/models'

function makePocket(overrides: Partial<Pocket> = {}): Pocket {
  return {
    ...baseMakePocket(overrides),
    ...(overrides.isLiquidSavings !== undefined ? { isLiquidSavings: overrides.isLiquidSavings } : {}),
    ...(overrides.targetDate !== undefined ? { targetDate: overrides.targetDate } : {}),
    ...(overrides.sinkingTemplateId !== undefined ? { sinkingTemplateId: overrides.sinkingTemplateId } : {}),
  }
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    ...baseMakeTx(overrides),
    ...(overrides.reflectionTag !== undefined ? { reflectionTag: overrides.reflectionTag } : {}),
  }
}

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
})

describe('Adversarial Probes: F1 Freedom Runway', () => {
  it('handles 0 spend, refund > expense netting, and incomplete 1- or 2-month history with empty middle month', () => {
    const wallet = makePocket({
      id: 'w-main',
      ownerUid: 'u1',
      mode: 'wallet',
      initialBalance: 6_000_000,
    })

    // Refund > expense in sole active month -> netSpend = 0 -> null runway
    const refundExceeds = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'e1', pocketId: 'w-main', type: 'expense', amount: 300_000, date: '2026-12-05' }),
        makeTx({ id: 'r1', pocketId: 'w-main', type: 'refund', amount: 800_000, date: '2026-12-06' }),
      ],
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(refundExceeds.avgMonthlySpend).toBe(0)
    expect(refundExceeds.runwayMonths).toBeNull()
    expect(refundExceeds.liquidSavingsTotal).toBe(6_500_000)

    // 2-month window with empty middle month: Oct=3M, Nov=0, Dec=3M -> earliest=Oct -> 3 months, avg=2M
    const emptyMiddle = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'e-oct', pocketId: 'w-main', type: 'expense', amount: 3_000_000, date: '2026-10-05' }),
        makeTx({ id: 'e-dec', pocketId: 'w-main', type: 'expense', amount: 3_000_000, date: '2026-12-05' }),
      ],
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(emptyMiddle.historyMonthsUsed).toBe(3)
    expect(emptyMiddle.isPartialHistory).toBe(false)
    expect(emptyMiddle.avgMonthlySpend).toBe(2_000_000)

    // Only M-1 (Nov) has spend, Dec is empty -> earliest=Nov -> 2 months (Nov + Dec), avg = 3M/2 = 1.5M
    const onlyM1 = computeFreedomRunway({
      pockets: [wallet],
      transactions: [
        makeTx({ id: 'e-nov', pocketId: 'w-main', type: 'expense', amount: 3_000_000, date: '2026-11-10' }),
      ],
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    expect(onlyM1.historyMonthsUsed).toBe(2)
    expect(onlyM1.isPartialHistory).toBe(true)
    expect(onlyM1.avgMonthlySpend).toBe(1_500_000)
  })

  it('respects isLiquidSavings:false on wallet vs true on goal, and excludes partner private/readonly in self scope', () => {
    const walletExcluded = makePocket({
      id: 'w-nonliq',
      ownerUid: 'u1',
      mode: 'wallet',
      initialBalance: 10_000_000,
      isLiquidSavings: false,
    })
    const goalIncluded = makePocket({
      id: 'g-liq',
      ownerUid: 'u1',
      mode: 'goal',
      initialBalance: 4_000_000,
      targetAmount: 10_000_000,
      isLiquidSavings: true,
    })
    const partnerPriv = makePocket({
      id: 'p-priv',
      ownerUid: 'u2',
      visibility: 'private',
      mode: 'wallet',
      initialBalance: 50_000_000,
    })
    const partnerRo = makePocket({
      id: 'p-ro',
      ownerUid: 'u2',
      visibility: 'readonly',
      readableUids: ['u2', 'u1'],
      writableUids: ['u2'],
      mode: 'wallet',
      initialBalance: 25_000_000,
    })

    expect(isLiquidSavingsPocket(walletExcluded)).toBe(false)
    expect(isLiquidSavingsPocket(goalIncluded)).toBe(true)

    const res = computeFreedomRunway({
      pockets: [walletExcluded, goalIncluded, partnerPriv, partnerRo],
      transactions: [
        makeTx({ id: 'e1', pocketId: 'w-nonliq', type: 'expense', amount: 2_000_000, date: '2026-12-02' }),
        makeTx({ id: 'ep1', pocketId: 'p-priv', type: 'expense', amount: 9_000_000, date: '2026-12-02' }),
        makeTx({ id: 'ep2', pocketId: 'p-ro', type: 'expense', amount: 5_000_000, date: '2026-12-02' }),
      ],
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })

    expect(res.liquidPocketCount).toBe(1)
    expect(res.liquidSavingsTotal).toBe(4_000_000)
    expect(res.avgMonthlySpend).toBe(2_000_000)
    expect(res.runwayMonths).toBe(2)
  })
})

describe('Adversarial Probes: F2 Aman Jajan Hari Ini', () => {
  it('handles last day of month (remainingDaysAfterToday===0), overspend, over-budget, past/future, and same-day refund', async () => {
    const budget = makePocket({ id: 'b1', mode: 'budget', monthlyBudget: 1_000_000 })

    await withTimezone('Asia/Jakarta', () => {
      // Last day of month: remainingDaysInclusive=1, remainingDaysAfterToday=0
      const lastDayOnTrack = computeDailySafeToSpend(
        budget,
        [
          makeTx({ id: 'p1', pocketId: 'b1', type: 'expense', amount: 800_000, date: '2026-12-10' }),
          makeTx({ id: 't1', pocketId: 'b1', type: 'expense', amount: 150_000, date: '2026-12-31' }),
        ],
        '2026-12',
        new Date('2026-12-31T05:00:00Z'),
      )
      expect(lastDayOnTrack.remainingDaysInclusive).toBe(1)
      expect(lastDayOnTrack.status).toBe('on_track')
      expect(lastDayOnTrack.dailySafeToSpend).toBe(50_000)

      // Last day overspent beyond monthlyBudget -> over_budget
      const lastDayOver = computeDailySafeToSpend(
        budget,
        [
          makeTx({ id: 'p1', pocketId: 'b1', type: 'expense', amount: 800_000, date: '2026-12-10' }),
          makeTx({ id: 't1', pocketId: 'b1', type: 'expense', amount: 250_000, date: '2026-12-31' }),
        ],
        '2026-12',
        new Date('2026-12-31T05:00:00Z'),
      )
      expect(lastDayOver.status).toBe('over_budget')
      expect(lastDayOver.dailySafeToSpend).toBe(0)
      expect(lastDayOver.overspentToday).toBe(true)

      // Mid-month overspend today -> recalibrated over remainingDaysAfterToday
      const midRecalibrated = computeDailySafeToSpend(
        makePocket({ id: 'b2', mode: 'budget', monthlyBudget: 3_100_000 }),
        [makeTx({ id: 't-mid', pocketId: 'b2', type: 'expense', amount: 300_000, date: '2026-12-01' })],
        '2026-12',
        new Date('2026-12-01T05:00:00Z'),
      )
      expect(midRecalibrated.status).toBe('recalibrated')
      expect(midRecalibrated.remainingDaysInclusive).toBe(31)
      expect(midRecalibrated.displayRemainingDays).toBe(30)
      expect(midRecalibrated.dailySafeToSpend).toBe(Math.floor(2_800_000 / 30))

      // Same-day refund offsetting spend keeps status on_track
      const sameDayRefund = computeDailySafeToSpend(
        makePocket({ id: 'b2', mode: 'budget', monthlyBudget: 3_100_000 }),
        [
          makeTx({ id: 'e-sd', pocketId: 'b2', type: 'expense', amount: 300_000, date: '2026-12-01' }),
          makeTx({ id: 'r-sd', pocketId: 'b2', type: 'refund', amount: 250_000, date: '2026-12-01' }),
        ],
        '2026-12',
        new Date('2026-12-01T05:00:00Z'),
      )
      expect(sameDayRefund.todaySpent).toBe(50_000)
      expect(sameDayRefund.status).toBe('on_track')
      expect(sameDayRefund.overspentToday).toBe(false)

      // Past & future month
      expect(computeDailySafeToSpend(budget, [], '2026-11', new Date('2026-12-10T05:00:00Z')).status).toBe(
        'past_month',
      )
      const future = computeDailySafeToSpend(
        makePocket({ id: 'b3', mode: 'budget', monthlyBudget: 3_100_000 }),
        [],
        '2027-01',
        new Date('2026-12-10T05:00:00Z'),
      )
      expect(future.status).toBe('on_track')
      expect(future.dailySafeToSpend).toBe(100_000)
    })
  })
})

describe('Adversarial Probes: F3 Ritual Gajian', () => {
  it('handles Dec 25..31 & Jan 1 cycle key, 1-pocket config, odd prime rounding on 100_001 IDR, and stale/archived/locked sanitization', async () => {
    await withTimezone('Asia/Jakarta', () => {
      expect(getPaydayCycleKey('2026-12-25')).toBe('2026-12')
      expect(getPaydayCycleKey('2026-12-31')).toBe('2026-12')
      expect(getPaydayCycleKey('2027-01-01')).toBe('2026-12')
      expect(getPaydayCycleKey('2026-01-01')).toBe('2025-12')
    })

    // 1-pocket config
    const onlyPocket = makePocket({ id: 'p-only', ownerUid: 'u1', mode: 'wallet' })
    const singleCfg = buildDefaultPaydayConfig([onlyPocket], 'u1', 'id')
    expect(singleCfg.sourcePocketId).toBe('p-only')
    expect(singleCfg.allocations.every((a) => a.pocketId === 'p-only')).toBe(true)

    // Odd prime rounding: 33/33/34 on 100_001 IDR
    const splits = computePaydaySplits(100_001, [
      { id: 'a', label: 'A', pct: 33, pocketId: 'p1' },
      { id: 'b', label: 'B', pct: 33, pocketId: 'p2' },
      { id: 'c', label: 'C', pct: 34, pocketId: 'p3' },
    ])
    expect(splits.map((s) => s.amount)).toEqual([33_000, 33_000, 34_001])
    expect(splits.reduce((s, r) => s + r.amount, 0)).toBe(100_001)

    // Stale, archived, locked destination pockets sanitized cleanly
    const pActive = makePocket({ id: 'p-active', ownerUid: 'u1', mode: 'wallet' })
    const pArchived = makePocket({ id: 'p-arch', ownerUid: 'u1', archived: true })
    const pLocked = makePocket({ id: 'p-lock', ownerUid: 'u1', mode: 'budget' })
    const sanitized = sanitizePaydayConfig(
      {
        sourcePocketId: 'p-missing',
        lastPaydayMonthKey: '2026-12',
        allocations: [
          { id: '1', label: 'A', pct: 40, pocketId: 'p-arch' },
          { id: '2', label: 'B', pct: 30, pocketId: 'p-lock' },
          { id: '3', label: 'C', pct: 30, pocketId: 'p-ghost' },
        ],
      },
      [pActive, pArchived, pLocked],
      'u1',
      'id',
      new Set(['p-lock']),
    )
    expect(sanitized.sourcePocketId).toBe('p-active')
    expect(sanitized.allocations.every((a) => a.pocketId === 'p-active')).toBe(true)
  })
})

describe('Adversarial Probes: F4 Savings Rate & Compounding', () => {
  it('handles negative net savings, zero income, RDPU 5% vs SBN 6% math, and avoids -0 artifact', () => {
    const neg = computeSavingsRate(4_000_000, 5_000_000)
    expect(neg.netSavings).toBe(-1_000_000)
    expect(neg.savingsRatePct).toBe(-25)
    expect(neg.tier).toBe('negative')

    const zeroInc = computeSavingsRate(0, 200_000)
    expect(zeroInc.savingsRatePct).toBeNull()
    expect(zeroInc.tier).toBe('no_income')

    const rdpu = computeCompoundingPreview(1_000_000, BENCHMARK_RATES.RDPU)
    const sbn = computeCompoundingPreview(1_000_000, BENCHMARK_RATES.SBN)
    expect(rdpu.horizons[0].futureValue).toBeLessThan(sbn.horizons[0].futureValue)
    expect(rdpu.horizons[2].futureValue).toBeLessThan(sbn.horizons[2].futureValue)

    // Probe tiny 1 IDR deficit: must not produce -0 or misclassify negative savings
    const tinyDeficit = computeSavingsRate(10_000_000, 10_000_001)
    expect(Object.is(tinyDeficit.savingsRatePct, -0)).toBe(false)
    expect(tinyDeficit.savingsRatePct).toBe(0)
    expect(tinyDeficit.tier).toBe('negative')
    expect(tinyDeficit.netSavings).toBe(-1)
  })

  it('normalizes yearly view monthly savings across active unlocked months rather than inflating 12x', async () => {
    await withTimezone('Asia/Jakarta', async () => {
      const dec15 = new Date('2026-12-15T10:00:00+07:00').getTime()
      await withFixedNow(dec15, () => {
        const p = makePocket({ id: 'p1', ownerUid: 'u1' })
        const proUser = makeUser({ uid: 'u1', billing: { plan: 'pro_annual', status: 'active' } })
        const txs = [
          makeTx({ id: 'i10', pocketId: 'p1', type: 'income', amount: 10_000_000, date: '2026-10-01' }),
          makeTx({ id: 'e10', pocketId: 'p1', type: 'expense', amount: 6_000_000, date: '2026-10-10' }),
          makeTx({ id: 'i11', pocketId: 'p1', type: 'income', amount: 10_000_000, date: '2026-11-01' }),
          makeTx({ id: 'e11', pocketId: 'p1', type: 'expense', amount: 6_000_000, date: '2026-11-10' }),
        ]
        // Monthly Dec has 0 -> RingkasanPage renders cleanly
        const html = renderToStaticMarkup(
          React.createElement(RingkasanPage, {
            user: proUser,
            pockets: [p],
            transactions: txs,
            customCategories: [],
            scope: 'self',
            viewYear: 2026,
            viewMonth: 11,
            hideAmounts: false,
            locale: 'id',
            onOpenUpgrade: () => undefined,
            initialSectionTab: 'insight',
          }),
        )
        expect(html).toContain('Savings Rate')
        expect(html).toContain('Kalau Konsisten')

        // Direct SavingsCompoundingCard yearly normalization check (4M/mo average)
        const cardHtml = renderToStaticMarkup(
          React.createElement(SavingsCompoundingCard, {
            savingsRate: computeSavingsRate(20_000_000, 12_000_000),
            monthlyNetSavingsForCompounding: 4_000_000,
            isYearly: true,
            hideAmounts: false,
            locale: 'id',
          }),
        )
        expect(cardHtml).toContain('Rp 4.000.000')
        expect(cardHtml).toContain('40%')
      })
    })
  })
})

describe('Adversarial Probes: F5 Sinking Funds', () => {
  it('clamps Jan 31 + 1 mo to Feb 28/29, handles past-due, already >= targetAmount, and empty targetDate', () => {
    expect(addMonthsToDateStr('2025-01-31', 1)).toBe('2025-02-28')
    expect(addMonthsToDateStr('2024-01-31', 1)).toBe('2024-02-29')

    const ref = new Date('2026-06-15T05:00:00Z')
    const pastDue = computeSinkingMonthlySetAside({
      targetAmount: 3_000_000,
      currentBalance: 1_000_000,
      targetDate: '2026-05-01',
      referenceDate: ref,
    })
    expect(pastDue.isPastDue).toBe(true)
    expect(pastDue.monthsRemaining).toBe(1)
    expect(pastDue.monthlySetAside).toBe(2_000_000)

    const reached = computeSinkingMonthlySetAside({
      targetAmount: 3_000_000,
      currentBalance: 3_500_000,
      targetDate: '2026-12-01',
      referenceDate: ref,
    })
    expect(reached.isGoalReached).toBe(true)
    expect(reached.remainingAmount).toBe(0)
    expect(reached.monthlySetAside).toBe(0)

    const emptyDate = computeSinkingMonthlySetAside({
      targetAmount: 3_000_000,
      currentBalance: 500_000,
      targetDate: '',
      referenceDate: ref,
    })
    expect(emptyDate.monthsRemaining).toBeNull()
    expect(emptyDate.monthlySetAside).toBeNull()
  })
})

describe('Adversarial Probes: F6 Reflection Privacy & Fallback', () => {
  it('never leaks partner reflectionTag into computeReflectionInsight or BerandaPage rows, and handles avgMonthlySpend===0', () => {
    const shared = makePocket({
      id: 'p-sh',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const partnerTx = makeTx({
      id: 'tx-partner',
      pocketId: 'p-sh',
      type: 'expense',
      amount: 777_000,
      createdByUid: 'u2',
      createdByName: 'Partner',
      date: '2026-12-05',
      reflectionTag: 'impulsif',
    })
    const ownTx = makeTx({
      id: 'tx-own',
      pocketId: 'p-sh',
      type: 'expense',
      amount: 300_000,
      createdByUid: 'u1',
      createdByName: 'Saya',
      date: '2026-12-05',
      reflectionTag: 'impulsif',
    })

    // avgMonthlySpend === 0 falls back to ownMonthExpenseTotal / 30 = 10_000/day -> 30 days
    const insight = computeReflectionInsight({
      transactions: [partnerTx, ownTx],
      monthKey: '2026-12',
      currentUid: 'u1',
      avgMonthlySpend: 0,
    })
    expect(insight.taggedCount).toBe(1)
    expect(insight.impulsifAmount).toBe(300_000)
    expect(insight.impulsifRunwayDays).toBe(30)

    // Even when only partner has a tagged expense in BerandaPage, tag pill & ReflectionInsightCard must NOT render
    const htmlPartnerOnlyTag = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [shared],
        transactions: [partnerTx],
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
    expect(htmlPartnerOnlyTag).not.toContain('Impulsive')
    expect(htmlPartnerOnlyTag).not.toContain('Monthly Reflection')

    // In combined scope, even user's own reflectionTag pill is hidden on shared pockets
    const htmlCombinedOwnTag = renderToStaticMarkup(
      React.createElement(BerandaPage, {
        pockets: [shared],
        transactions: [ownTx],
        customCategories: [],
        currentUid: 'u1',
        scope: 'combined',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'en',
        onEditTransaction: () => undefined,
        onDeleteTransaction: () => undefined,
      }),
    )
    expect(htmlCombinedOwnTag).not.toContain('Impulsive')
    expect(htmlCombinedOwnTag).not.toContain('Monthly Reflection')
  })
})

describe('Adversarial Probes: F7 Couple Money Date & Private Jajan Isolation', () => {
  it('handles unpaired user, no shared goals, all shared goals 100%, and hides partner private pockets', () => {
    const unpaired = makeUser({ uid: 'u1', couple: { coupleId: null } })
    expect(
      computeMoneyDateRecap({ user: unpaired, pockets: [], transactions: [], monthKey: '2026-12' }),
    ).toBeNull()

    const paired = makeUser({ uid: 'u1', couple: { coupleId: 'c1', partnerUid: 'u2' } })
    const gDone1 = makePocket({
      id: 'g1',
      ownerUid: 'u1',
      visibility: 'shared',
      mode: 'goal',
      initialBalance: 1_000_000,
      targetAmount: 1_000_000,
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const gDone2 = makePocket({
      id: 'g2',
      ownerUid: 'u2',
      visibility: 'shared',
      mode: 'goal',
      initialBalance: 3_000_000,
      targetAmount: 2_000_000, // 150%
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const partnerPriv = makePocket({
      id: 'p-u2-priv',
      ownerUid: 'u2',
      visibility: 'private',
      mode: 'budget',
      initialBalance: 9_000_000,
      readableUids: ['u2'],
      writableUids: ['u2'],
    })
    const partnerPrivTxs = [
      makeTx({ id: 'p-inc', pocketId: 'p-u2-priv', type: 'income', amount: 88_000_000, date: '2026-12-01' }),
      makeTx({ id: 'p-exp', pocketId: 'p-u2-priv', type: 'expense', amount: 12_000_000, date: '2026-12-02' }),
    ]

    const allDone = computeMoneyDateRecap({
      user: paired,
      pockets: [gDone1, gDone2, partnerPriv],
      transactions: partnerPrivTxs,
      monthKey: '2026-12',
    })!
    expect(allDone.combinedIncome).toBe(0)
    expect(allDone.combinedSpend).toBe(0)
    expect(allDone.nearestSharedGoal?.pocketId).toBe('g2')
    expect(allDone.nearestSharedGoal?.progressPct).toBe(150)
    expect(allDone.myPrivateJajanPockets).toEqual([])

    const noGoals = computeMoneyDateRecap({
      user: paired,
      pockets: [partnerPriv],
      transactions: partnerPrivTxs,
      monthKey: '2026-12',
    })!
    expect(noGoals.nearestSharedGoal).toBeNull()
    expect(noGoals.myPrivateJajanPockets).toEqual([])
  })

  it('avoids -0 pctChange in computeMoneyDateRecap bigShift', () => {
    const paired = makeUser({ uid: 'u1', couple: { coupleId: 'c1', partnerUid: 'u2' } })
    const shared = makePocket({
      id: 'p-sh',
      ownerUid: 'u1',
      visibility: 'shared',
      readableUids: ['u1', 'u2'],
      writableUids: ['u1', 'u2'],
    })
    const recap = computeMoneyDateRecap({
      user: paired,
      pockets: [shared],
      transactions: [
        makeTx({ id: 'prev', pocketId: 'p-sh', type: 'expense', amount: 10_000_000, categoryId: 'makan', date: '2026-11-10' }),
        makeTx({ id: 'curr', pocketId: 'p-sh', type: 'expense', amount: 9_999_999, categoryId: 'makan', date: '2026-12-10' }),
      ],
      monthKey: '2026-12',
    })!
    expect(Object.is(recap.bigShift.pctChange, -0)).toBe(false)
  })
})

describe('Adversarial Probes: SSR Rendering & R2 Design Token Scan', () => {
  it('SSR renders all 6 new components cleanly without browser globals', () => {
    const user = makeUser({ uid: 'u1', couple: { coupleId: 'c1', partnerUid: 'u2' } })
    const p1 = makePocket({ id: 'p1', ownerUid: 'u1', mode: 'wallet', initialBalance: 5_000_000 })
    const runway = computeFreedomRunway({
      pockets: [p1],
      transactions: [makeTx({ id: 'e1', pocketId: 'p1', type: 'expense', amount: 1_000_000, date: '2026-12-05' })],
      scope: 'self',
      monthKey: '2026-12',
      currentUid: 'u1',
    })
    const insight = computeReflectionInsight({
      transactions: [makeTx({ id: 'e2', pocketId: 'p1', type: 'expense', amount: 100_000, createdByUid: 'u1', date: '2026-12-05', reflectionTag: 'impulsif' })],
      monthKey: '2026-12',
      currentUid: 'u1',
      avgMonthlySpend: 1_000_000,
    })
    const recap = computeMoneyDateRecap({ user, pockets: [p1], transactions: [], monthKey: '2026-12' })!

    expect(renderToStaticMarkup(React.createElement(FreedomRunwayCard, { runway, hideAmounts: false, locale: 'id' }))).toContain('Freedom Runway')
    expect(renderToStaticMarkup(React.createElement(ReflectionInsightCard, { insight, hideAmounts: false, locale: 'id' }))).toContain('Refleksi Bulan Ini')
    expect(renderToStaticMarkup(React.createElement(SinkingFundTemplates, { locale: 'id', hideAmounts: false, onSelectTemplate: () => undefined }))).toContain('Lebaran')
    expect(renderToStaticMarkup(React.createElement(RitualGajianModal, { open: true, onClose: () => undefined, user, pockets: [p1], locale: 'id', onExecutePaydaySplit: () => undefined }))).toContain('Ritual Gajian')
    expect(renderToStaticMarkup(React.createElement(SavingsCompoundingCard, { savingsRate: computeSavingsRate(5_000_000, 3_000_000), monthlyNetSavingsForCompounding: 2_000_000, isYearly: false, hideAmounts: false, locale: 'id' }))).toContain('6% SBN')
    expect(renderToStaticMarkup(React.createElement(MoneyDateCard, { recap, allCategories: ALL_DEFAULT_CATEGORIES, hideAmounts: false, locale: 'id' }))).toContain('5-Minute Money Date')
    expect(SINKING_FUND_TEMPLATES).toHaveLength(6)

    // Couple-mode RingkasanPage renders MoneyDateCard & SavingsCompoundingCard without extra 🔒 emojis
    const pairedFree = makeUser({
      uid: 'u1',
      couple: { coupleId: 'c1', partnerUid: 'u2', partnerName: 'Pasangan' },
      billing: { plan: 'free', status: 'none' },
    })
    const ringHtml = renderToStaticMarkup(
      React.createElement(RingkasanPage, {
        user: pairedFree,
        pockets: [p1],
        transactions: [],
        customCategories: [],
        scope: 'combined',
        viewYear: 2026,
        viewMonth: 11,
        hideAmounts: true,
        locale: 'en',
        onOpenUpgrade: () => undefined,
        initialSectionTab: 'insight',
      }),
    )
    expect(ringHtml).toContain('5-Minute Money Date')
    expect(ringHtml).toContain('If Consistent')
    expect(ringHtml).toContain('Rp ••••••')

    // PocketPage renders F2 Aman Jajan & F5 Sinking set-aside and hides amounts when hideAmounts=true
    const bPocket = makePocket({ id: 'b-food', ownerUid: 'u1', mode: 'budget', monthlyBudget: 3_000_000 })
    const gPocket = makePocket({
      id: 'g-mudik',
      ownerUid: 'u1',
      mode: 'goal',
      targetAmount: 5_000_000,
      targetDate: '2027-06-01',
    })
    const pocketHtml = renderToStaticMarkup(
      React.createElement(PocketPage, {
        user: pairedFree,
        pockets: [bPocket, gPocket],
        transactions: [],
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: true,
        locale: 'en',
        onCreatePocket: () => undefined,
        onUpdatePocket: () => undefined,
        onArchivePocket: () => undefined,
        onOpenUpgrade: () => undefined,
        onOpenRitualGajian: () => undefined,
      }),
    )
    expect(pocketHtml).toContain('Payday Ritual')
    expect(pocketHtml).toContain('Sinking Fund Templates')
    expect(pocketHtml).toContain('Rp ••••')

    // Goal pocket with targetDate but null/0 targetAmount must not render an empty sinking pill
    const goalNoTarget = makePocket({
      id: 'g-notarget',
      ownerUid: 'u1',
      mode: 'goal',
      targetAmount: null,
      targetDate: '2027-06-01',
    })
    const noTargetHtml = renderToStaticMarkup(
      React.createElement(PocketPage, {
        user: pairedFree,
        pockets: [goalNoTarget],
        transactions: [],
        scope: 'self',
        monthKey: '2026-12',
        hideAmounts: false,
        locale: 'en',
        onCreatePocket: () => undefined,
        onUpdatePocket: () => undefined,
        onArchivePocket: () => undefined,
        onOpenUpgrade: () => undefined,
      }),
    )
    expect(noTargetHtml).not.toContain('lucide-calendar"')
  })

  it('R2 scan: zero bg-white, text-white, bg-gradient-, animate-bounce, Plus Jakarta Sans, or 🔒 in new Ringkasan components', () => {
    const root = process.cwd()
    const files: string[] = []
    for (const dir of ['src/components', 'src/pages']) {
      for (const name of fs.readdirSync(path.join(root, dir))) {
        if (name.endsWith('.tsx')) files.push(path.join(dir, name))
      }
    }
    files.push('src/App.tsx')

    for (const rel of files) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(src, `${rel} must not contain bg-white`).not.toContain('bg-white')
      expect(src, `${rel} must not contain text-white`).not.toContain('text-white')
      expect(src, `${rel} must not contain bg-gradient-`).not.toContain('bg-gradient-')
      expect(src, `${rel} must not contain animate-bounce`).not.toContain('animate-bounce')
      expect(src, `${rel} must not contain Plus Jakarta`).not.toContain('Plus Jakarta')
      expect(src, `${rel} must not contain rgba(`).not.toContain('rgba(')
    }

    for (const rel of ['src/components/SavingsCompoundingCard.tsx', 'src/components/MoneyDateCard.tsx']) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(src, `${rel} must not contain 🔒 emoji`).not.toContain('🔒')
    }
  })
})
