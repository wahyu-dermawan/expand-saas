import type {
  CoupleScope,
  Locale,
  PaydayConfig,
  PaydaySplitAllocation,
  Pocket,
  PocketMode,
  SinkingTemplateId,
  Transaction,
  UserDoc,
} from '../types/models'
import {
  addMonthsToDateStr,
  getDaysInMonth,
  getLocalDateStr,
  getPaydayCycleKey,
  shiftMonthKey,
} from './date'
import { computePocketMetrics, filterPocketsByScope } from './pocketMath'

// ============================================================================
// F1: Freedom Runway ("Dana Darurat dalam Bulan")
// ============================================================================

export const RUNWAY_MILESTONES = [1, 3, 6, 12] as const
export type RunwayMilestone = (typeof RUNWAY_MILESTONES)[number]

export interface FreedomRunwayResult {
  liquidSavingsTotal: number
  liquidPocketCount: number
  avgMonthlySpend: number
  /** Number of months (0..3) used as denominator from [M-2, M-1, M] */
  historyMonthsUsed: number
  /** True when 1 or 2 months of expense history exist instead of full 3 */
  isPartialHistory: boolean
  /** Runway in months rounded to 1 decimal, or null when avgMonthlySpend === 0 */
  runwayMonths: number | null
  /** Highest reached milestone in [1,3,6,12], or 0 if <1, or null if runwayMonths === null */
  currentMilestone: 0 | RunwayMilestone | null
  /** Next milestone in [1,3,6,12], or null if >= 12 */
  nextMilestone: RunwayMilestone | null
  /** Extra IDR needed to reach nextMilestone (0 if reached 12 or avgMonthlySpend === 0) */
  amountToNextMilestone: number
  /** avgMonthlySpend / 30 (IDR/day), 0 if avgMonthlySpend === 0 */
  dailyBurnRate: number
}

export function isLiquidSavingsPocket(pocket: Pocket): boolean {
  if (pocket.archived) return false
  if (pocket.isLiquidSavings === true) return true
  if (pocket.isLiquidSavings === false) return false
  return pocket.mode === 'wallet'
}

export function computeFreedomRunway(params: {
  pockets: Pocket[]
  transactions: Transaction[]
  scope: CoupleScope
  monthKey: string
  currentUid: string
}): FreedomRunwayResult {
  const { pockets, transactions, scope, monthKey, currentUid } = params

  const scopedPockets = filterPocketsByScope(pockets, scope, currentUid)
  const scopedPocketIds = new Set(scopedPockets.map((p) => p.id))

  const liquidPockets = scopedPockets.filter(isLiquidSavingsPocket)
  const liquidPocketCount = liquidPockets.length
  const liquidSavingsTotal = liquidPockets.reduce(
    (sum, p) => sum + Math.max(0, computePocketMetrics(p, transactions, monthKey, currentUid).balance),
    0,
  )

  const m2 = shiftMonthKey(monthKey, -2)
  const m1 = shiftMonthKey(monthKey, -1)
  const windowMonths = [m2, m1, monthKey]
  const windowSet = new Set(windowMonths)

  const expByMonth: Record<string, number> = {}
  const refByMonth: Record<string, number> = {}
  let earliestExpenseMonthKey: string | null = null

  for (const tx of transactions) {
    if (!scopedPocketIds.has(tx.pocketId)) continue
    if (tx.monthKey > monthKey) continue

    if (tx.type === 'expense') {
      if (earliestExpenseMonthKey === null || tx.monthKey < earliestExpenseMonthKey) {
        earliestExpenseMonthKey = tx.monthKey
      }
      if (windowSet.has(tx.monthKey)) {
        expByMonth[tx.monthKey] = (expByMonth[tx.monthKey] ?? 0) + tx.amount
      }
    } else if (tx.type === 'refund') {
      if (windowSet.has(tx.monthKey)) {
        refByMonth[tx.monthKey] = (refByMonth[tx.monthKey] ?? 0) + tx.amount
      }
    }
  }

  let totalWindowSpend = 0
  let anyPositiveMonth = false
  for (const mk of windowMonths) {
    const net = Math.max(0, (expByMonth[mk] ?? 0) - (refByMonth[mk] ?? 0))
    if (net > 0) anyPositiveMonth = true
    totalWindowSpend += net
  }

  if (!earliestExpenseMonthKey || !anyPositiveMonth) {
    return {
      liquidSavingsTotal,
      liquidPocketCount,
      avgMonthlySpend: 0,
      historyMonthsUsed: 0,
      isPartialHistory: false,
      runwayMonths: null,
      currentMilestone: null,
      nextMilestone: null,
      amountToNextMilestone: 0,
      dailyBurnRate: 0,
    }
  }

  const historyMonthsUsed = windowMonths.filter((mk) => mk >= earliestExpenseMonthKey!).length
  const avgMonthlySpend =
    historyMonthsUsed > 0 ? Math.round(totalWindowSpend / historyMonthsUsed) : 0
  const isPartialHistory = historyMonthsUsed > 0 && historyMonthsUsed < 3

  const runwayMonths =
    avgMonthlySpend > 0 ? Math.round((liquidSavingsTotal / avgMonthlySpend) * 10) / 10 : null

  let currentMilestone: 0 | RunwayMilestone | null = null
  if (runwayMonths !== null) {
    if (runwayMonths >= 12) currentMilestone = 12
    else if (runwayMonths >= 6) currentMilestone = 6
    else if (runwayMonths >= 3) currentMilestone = 3
    else if (runwayMonths >= 1) currentMilestone = 1
    else currentMilestone = 0
  }

  const nextMilestone =
    runwayMonths !== null
      ? (RUNWAY_MILESTONES.find((m) => runwayMonths < m) ?? null)
      : null

  const amountToNextMilestone =
    nextMilestone !== null && avgMonthlySpend > 0
      ? Math.max(0, Math.ceil(nextMilestone * avgMonthlySpend - liquidSavingsTotal))
      : 0

  const dailyBurnRate = avgMonthlySpend > 0 ? avgMonthlySpend / 30 : 0

  return {
    liquidSavingsTotal,
    liquidPocketCount,
    avgMonthlySpend,
    historyMonthsUsed,
    isPartialHistory,
    runwayMonths,
    currentMilestone,
    nextMilestone,
    amountToNextMilestone,
    dailyBurnRate,
  }
}

// ============================================================================
// F2: Aman Jajan Hari Ini (Daily Safe-to-Spend + Room for Error)
// ============================================================================

export type DailyPaceStatus =
  | 'on_track'
  | 'recalibrated'
  | 'over_budget'
  | 'past_month'
  | 'not_budget'

export interface DailySafeToSpendResult {
  status: DailyPaceStatus
  monthlyBudget: number
  monthNetSpend: number
  remainingBudget: number
  /** Days left including today (current month), totalDays (future month), 0 (past month) */
  remainingDaysInclusive: number
  /** Remaining days shown in UI (remainingDaysInclusive - 1 when recalibrated for tomorrow) */
  displayRemainingDays: number
  /** Start-of-day daily allowance for today */
  todayAllowance: number
  /** Net expense logged today (expenses - refunds on todayStr) */
  todaySpent: number
  /** Remaining allowance for today (max 0) */
  todayRemaining: number
  /** Live safe-to-spend per day (recalibrated for remainingDaysAfterToday if overspent today) */
  dailySafeToSpend: number
  /** True when todaySpent > todayAllowance && remainingBudget > 0 */
  overspentToday: boolean
}

export function computeDailySafeToSpend(
  pocket: Pocket,
  transactions: Transaction[],
  monthKey: string,
  now: Date = new Date(),
): DailySafeToSpendResult {
  if (pocket.mode !== 'budget' || !pocket.monthlyBudget || pocket.monthlyBudget <= 0) {
    return {
      status: 'not_budget',
      monthlyBudget: 0,
      monthNetSpend: 0,
      remainingBudget: 0,
      remainingDaysInclusive: 0,
      displayRemainingDays: 0,
      todayAllowance: 0,
      todaySpent: 0,
      todayRemaining: 0,
      dailySafeToSpend: 0,
      overspentToday: false,
    }
  }

  const todayStr = getLocalDateStr(now)
  const todayMonthKey = todayStr.slice(0, 7)
  const todayDay = Number(todayStr.slice(8, 10))

  const viewYear = Number(monthKey.slice(0, 4))
  const viewMonthIndex = Number(monthKey.slice(5, 7)) - 1
  const totalDays = getDaysInMonth(viewYear, viewMonthIndex)

  let priorExpense = 0
  let priorRefund = 0
  let todayExpense = 0
  let todayRefund = 0

  for (const tx of transactions) {
    if (tx.pocketId !== pocket.id || tx.monthKey !== monthKey) continue
    if (monthKey === todayMonthKey && tx.date === todayStr) {
      if (tx.type === 'expense') todayExpense += tx.amount
      else if (tx.type === 'refund') todayRefund += tx.amount
    } else if (monthKey !== todayMonthKey || tx.date < todayStr) {
      if (tx.type === 'expense') priorExpense += tx.amount
      else if (tx.type === 'refund') priorRefund += tx.amount
    }
  }

  const monthNetSpend = Math.max(0, priorExpense + todayExpense - (priorRefund + todayRefund))
  const priorNetSpend = Math.max(0, priorExpense - priorRefund)
  const todaySpent = Math.max(0, todayExpense - todayRefund)
  const remainingBudget = pocket.monthlyBudget - monthNetSpend

  if (monthKey < todayMonthKey) {
    return {
      status: 'past_month',
      monthlyBudget: pocket.monthlyBudget,
      monthNetSpend,
      remainingBudget,
      remainingDaysInclusive: 0,
      displayRemainingDays: 0,
      todayAllowance: 0,
      todaySpent: 0,
      todayRemaining: 0,
      dailySafeToSpend: 0,
      overspentToday: false,
    }
  }

  if (monthKey > todayMonthKey) {
    const daily = Math.floor(pocket.monthlyBudget / totalDays)
    return {
      status: 'on_track',
      monthlyBudget: pocket.monthlyBudget,
      monthNetSpend,
      remainingBudget,
      remainingDaysInclusive: totalDays,
      displayRemainingDays: totalDays,
      todayAllowance: daily,
      todaySpent: 0,
      todayRemaining: daily,
      dailySafeToSpend: daily,
      overspentToday: false,
    }
  }

  const remainingDaysInclusive = Math.max(1, totalDays - todayDay + 1)
  const remainingDaysAfterToday = remainingDaysInclusive - 1
  const budgetAtStartOfDay = pocket.monthlyBudget - priorNetSpend
  const todayAllowance =
    budgetAtStartOfDay > 0 ? Math.floor(budgetAtStartOfDay / remainingDaysInclusive) : 0
  const todayRemaining = Math.max(0, todayAllowance - todaySpent)

  if (remainingBudget <= 0) {
    return {
      status: 'over_budget',
      monthlyBudget: pocket.monthlyBudget,
      monthNetSpend,
      remainingBudget,
      remainingDaysInclusive,
      displayRemainingDays: remainingDaysInclusive,
      todayAllowance,
      todaySpent,
      todayRemaining,
      dailySafeToSpend: 0,
      overspentToday: todaySpent > todayAllowance,
    }
  }

  if (todaySpent > todayAllowance && remainingDaysAfterToday > 0) {
    return {
      status: 'recalibrated',
      monthlyBudget: pocket.monthlyBudget,
      monthNetSpend,
      remainingBudget,
      remainingDaysInclusive,
      displayRemainingDays: remainingDaysAfterToday,
      todayAllowance,
      todaySpent,
      todayRemaining,
      dailySafeToSpend: Math.floor(remainingBudget / remainingDaysAfterToday),
      overspentToday: true,
    }
  }

  return {
    status: 'on_track',
    monthlyBudget: pocket.monthlyBudget,
    monthNetSpend,
    remainingBudget,
    remainingDaysInclusive,
    displayRemainingDays: remainingDaysInclusive,
    todayAllowance,
    todaySpent,
    todayRemaining,
    dailySafeToSpend: Math.floor(remainingBudget / remainingDaysInclusive),
    overspentToday: todaySpent > todayAllowance,
  }
}

// ============================================================================
// F3: 10-Second "Ritual Gajian" (Pay-Yourself-First Split)
// ============================================================================

export interface DefaultPaydayTemplateItem {
  id: string
  labelId: string
  labelEn: string
  pct: number
  preferredModes: PocketMode[]
  keywords: string[]
}

export const DEFAULT_PAYDAY_TEMPLATES: DefaultPaydayTemplateItem[] = [
  {
    id: 'needs',
    labelId: 'Kebutuhan',
    labelEn: 'Needs',
    pct: 50,
    preferredModes: ['budget', 'wallet'],
    keywords: ['harian', 'makan', 'belanja', 'kebutuhan', 'needs'],
  },
  {
    id: 'emergency',
    labelId: 'Darurat',
    labelEn: 'Emergency',
    pct: 20,
    preferredModes: ['wallet', 'goal'],
    keywords: ['darurat', 'utama', 'tabungan', 'emergency'],
  },
  {
    id: 'invest',
    labelId: 'Investasi',
    labelEn: 'Invest',
    pct: 15,
    preferredModes: ['goal', 'wallet'],
    keywords: ['invest', 'rdpu', 'sbn', 'liburan', 'goal'],
  },
  {
    id: 'fun',
    labelId: 'Jajan',
    labelEn: 'Fun / Treat',
    pct: 15,
    preferredModes: ['budget', 'wallet'],
    keywords: ['jajan', 'hiburan', 'fun', 'harian'],
  },
]

export function isPaydayWindow(now: Date = new Date()): boolean {
  const day = Number(getLocalDateStr(now).slice(8, 10))
  return day >= 25 || day <= 1
}

export function shouldSuggestPaydayRitual(user: UserDoc, now: Date = new Date()): boolean {
  return isPaydayWindow(now) && user.settings.paydayConfig?.lastPaydayMonthKey !== getPaydayCycleKey(now)
}

export function buildDefaultPaydayConfig(
  pockets: Pocket[],
  currentUid: string,
  locale: Locale,
  lockedPocketIds?: Set<string>,
): PaydayConfig {
  const writableActive = pockets.filter(
    (p) => !p.archived && p.writableUids.includes(currentUid) && !lockedPocketIds?.has(p.id),
  )

  if (writableActive.length === 0) {
    return {
      sourcePocketId: '',
      lastPaydayMonthKey: null,
      allocations: DEFAULT_PAYDAY_TEMPLATES.map((t) => ({
        id: t.id,
        label: locale === 'en' ? t.labelEn : t.labelId,
        pct: t.pct,
        pocketId: '',
      })),
    }
  }

  const sourcePocket =
    writableActive.find((p) => p.mode === 'wallet' && p.ownerUid === currentUid) ??
    writableActive.find((p) => p.mode === 'wallet') ??
    writableActive[0]

  if (writableActive.length === 1) {
    return {
      sourcePocketId: sourcePocket.id,
      lastPaydayMonthKey: null,
      allocations: DEFAULT_PAYDAY_TEMPLATES.map((t) => ({
        id: t.id,
        label: locale === 'en' ? t.labelEn : t.labelId,
        pct: t.pct,
        pocketId: sourcePocket.id,
      })),
    }
  }

  const allocations: PaydaySplitAllocation[] = DEFAULT_PAYDAY_TEMPLATES.map((t) => {
    let matched = writableActive.find((p) =>
      t.keywords.some((kw) => p.name.toLowerCase().includes(kw)),
    )
    if (!matched) {
      for (const mode of t.preferredModes) {
        matched = writableActive.find((p) => p.mode === mode)
        if (matched) break
      }
    }
    return {
      id: t.id,
      label: locale === 'en' ? t.labelEn : t.labelId,
      pct: t.pct,
      pocketId: matched ? matched.id : sourcePocket.id,
    }
  })

  return {
    sourcePocketId: sourcePocket.id,
    lastPaydayMonthKey: null,
    allocations,
  }
}

export function sanitizePaydayConfig(
  config: PaydayConfig,
  pockets: Pocket[],
  currentUid: string,
  locale: Locale,
  lockedPocketIds?: Set<string>,
): PaydayConfig {
  const writableSet = new Set(
    pockets
      .filter((p) => !p.archived && p.writableUids.includes(currentUid) && !lockedPocketIds?.has(p.id))
      .map((p) => p.id),
  )

  const fallback = buildDefaultPaydayConfig(pockets, currentUid, locale, lockedPocketIds)
  const sourcePocketId = writableSet.has(config.sourcePocketId)
    ? config.sourcePocketId
    : fallback.sourcePocketId

  const rawAllocs = config.allocations.length > 0 ? config.allocations : fallback.allocations
  const allocations = rawAllocs.slice(0, 8).map((alloc) => ({
    ...alloc,
    pocketId: writableSet.has(alloc.pocketId)
      ? alloc.pocketId
      : writableSet.size === 0
        ? ''
        : sourcePocketId,
  }))

  return {
    sourcePocketId,
    lastPaydayMonthKey: config.lastPaydayMonthKey ?? null,
    allocations,
  }
}

export function validatePaydayAllocations(allocations: PaydaySplitAllocation[]): {
  valid: boolean
  totalPct: number
  error?: 'empty' | 'pct_sum' | 'invalid_pct' | 'missing_pocket'
} {
  if (!Array.isArray(allocations) || allocations.length === 0) {
    return { valid: false, totalPct: 0, error: 'empty' }
  }
  if (allocations.length > 8) {
    return { valid: false, totalPct: 0, error: 'invalid_pct' }
  }

  let totalPct = 0
  for (const alloc of allocations) {
    if (!Number.isInteger(alloc.pct) || alloc.pct < 0 || alloc.pct > 100) {
      return { valid: false, totalPct, error: 'invalid_pct' }
    }
    totalPct += alloc.pct
  }

  if (totalPct !== 100) {
    return { valid: false, totalPct, error: 'pct_sum' }
  }

  for (const alloc of allocations) {
    if (alloc.pct > 0 && !alloc.pocketId.trim()) {
      return { valid: false, totalPct, error: 'missing_pocket' }
    }
  }

  return { valid: true, totalPct }
}

export function computePaydaySplits(
  salaryIdr: number,
  allocations: PaydaySplitAllocation[],
): Array<PaydaySplitAllocation & { amount: number }> {
  const check = validatePaydayAllocations(allocations)
  if (!check.valid) {
    throw new Error(`Invalid payday allocations: ${check.error}`)
  }

  const salary = Math.max(0, Math.round(salaryIdr))
  const floored = allocations.map((a) => Math.floor((salary * a.pct) / 100))
  const flooredSum = floored.reduce((acc, val) => acc + val, 0)
  const diff = salary - flooredSum

  const eligibleIndices = allocations
    .map((a, idx) => ({ idx, pct: a.pct, rem: (salary * a.pct) % 100 }))
    .filter((entry) => entry.pct > 0)
    .sort((a, b) => {
      if (b.rem !== a.rem) return b.rem - a.rem
      if (b.pct !== a.pct) return b.pct - a.pct
      return a.idx - b.idx
    })

  const amounts = [...floored]
  for (let k = 0; k < diff && k < eligibleIndices.length; k++) {
    amounts[eligibleIndices[k].idx] += 1
  }

  return allocations.map((a, idx) => ({
    ...a,
    amount: amounts[idx],
  }))
}

// ============================================================================
// F4: Savings Rate + "Kalau Konsisten" Compounding Preview
// ============================================================================

export const BENCHMARK_RATES = {
  RDPU: 0.05, // 5.0% p.a.
  SBN: 0.06, // 6.0% p.a.
} as const

export type SavingsRateTier = 'no_income' | 'negative' | 'building' | 'steady' | 'strong'

export interface SavingsRateResult {
  income: number
  spend: number
  netSavings: number
  /** Percentage rounded to 1 decimal, or null when income <= 0 */
  savingsRatePct: number | null
  tier: SavingsRateTier
}

export interface CompoundingHorizon {
  years: 1 | 3 | 5
  months: number
  principal: number
  futureValue: number
  estimatedYield: number
}

export interface CompoundingPreviewResult {
  monthlyContribution: number
  annualRate: number
  hasPositiveSavings: boolean
  horizons: CompoundingHorizon[]
}

export function computeSavingsRate(income: number, spend: number): SavingsRateResult {
  const netSavings = income - spend
  if (income <= 0) {
    return {
      income,
      spend,
      netSavings,
      savingsRatePct: null,
      tier: 'no_income',
    }
  }

  const rawPct = Math.round(((income - spend) / income) * 1000) / 10
  const savingsRatePct = rawPct === 0 ? 0 : rawPct
  let tier: SavingsRateTier
  if (netSavings < 0 || savingsRatePct < 0) tier = 'negative'
  else if (savingsRatePct < 10) tier = 'building'
  else if (savingsRatePct < 20) tier = 'steady'
  else tier = 'strong'

  return {
    income,
    spend,
    netSavings,
    savingsRatePct,
    tier,
  }
}

export function computeCompoundingPreview(
  monthlyNetSavings: number,
  annualRate: number = BENCHMARK_RATES.SBN,
): CompoundingPreviewResult {
  const monthlyContribution = monthlyNetSavings > 0 ? Math.round(monthlyNetSavings) : 0
  const hasPositiveSavings = monthlyContribution > 0
  const yearsList: Array<1 | 3 | 5> = [1, 3, 5]
  const r = annualRate / 12

  const horizons: CompoundingHorizon[] = yearsList.map((years) => {
    const months = years * 12
    const principal = monthlyContribution * months
    if (monthlyContribution <= 0) {
      return { years, months, principal: 0, futureValue: 0, estimatedYield: 0 }
    }
    if (r === 0) {
      return { years, months, principal, futureValue: principal, estimatedYield: 0 }
    }
    const futureValue = Math.round(
      monthlyContribution * ((Math.pow(1 + r, months) - 1) / r),
    )
    const estimatedYield = Math.max(0, futureValue - principal)
    return { years, months, principal, futureValue, estimatedYield }
  })

  return {
    monthlyContribution,
    annualRate,
    hasPositiveSavings,
    horizons,
  }
}

// ============================================================================
// F5: Indonesian Sinking Fund Templates (Anti-Paylater)
// ============================================================================

export interface SinkingFundTemplate {
  id: SinkingTemplateId
  nameId: string
  nameEn: string
  subtitleId: string
  subtitleEn: string
  icon: string
  color: string
  defaultTargetIdr: number
  defaultMonthsAhead: number
  cadenceMonths: number
}

export const SINKING_FUND_TEMPLATES: SinkingFundTemplate[] = [
  {
    id: 'lebaran',
    nameId: 'Lebaran & Mudik',
    nameEn: 'Eid & Homecoming',
    subtitleId: 'THR, hampers & perjalanan',
    subtitleEn: 'Gifts, hampers & travel',
    icon: '🌙',
    color: '#0F766E',
    defaultTargetIdr: 5_000_000,
    defaultMonthsAhead: 12,
    cadenceMonths: 12,
  },
  {
    id: 'pajak_stnk',
    nameId: 'Pajak STNK',
    nameEn: 'Vehicle Tax (STNK)',
    subtitleId: 'Tahunan motor / mobil',
    subtitleEn: 'Annual registration renewal',
    icon: '🛵',
    color: '#0369A1',
    defaultTargetIdr: 1_500_000,
    defaultMonthsAhead: 12,
    cadenceMonths: 12,
  },
  {
    id: 'kondangan',
    nameId: 'Dana Kondangan',
    nameEn: 'Wedding & Gift Fund',
    subtitleId: 'Amplop & acara keluarga',
    subtitleEn: 'Gifts & family events',
    icon: '💌',
    color: '#C83E4D',
    defaultTargetIdr: 2_000_000,
    defaultMonthsAhead: 6,
    cadenceMonths: 6,
  },
  {
    id: 'qurban',
    nameId: 'Tabungan Qurban',
    nameEn: 'Qurban Fund',
    subtitleId: 'Cicil tenang tiap bulan',
    subtitleEn: 'Steady monthly set-aside',
    icon: '🐐',
    color: '#15803D',
    defaultTargetIdr: 3_500_000,
    defaultMonthsAhead: 12,
    cadenceMonths: 12,
  },
  {
    id: 'servis',
    nameId: 'Servis Kendaraan',
    nameEn: 'Vehicle Maintenance',
    subtitleId: 'Oli, ban & perawatan rutin',
    subtitleEn: 'Oil, tires & scheduled care',
    icon: '🔧',
    color: '#B45309',
    defaultTargetIdr: 1_200_000,
    defaultMonthsAhead: 6,
    cadenceMonths: 6,
  },
  {
    id: 'tahun_ajaran',
    nameId: 'Tahun Ajaran Baru',
    nameEn: 'School Year Fund',
    subtitleId: 'Buku, seragam & uang pangkal',
    subtitleEn: 'Books, uniforms & tuition',
    icon: '🎒',
    color: '#4338CA',
    defaultTargetIdr: 4_000_000,
    defaultMonthsAhead: 12,
    cadenceMonths: 12,
  },
]

export interface SinkingSetAsideResult {
  remainingAmount: number
  monthsRemaining: number | null
  monthlySetAside: number | null
  isGoalReached: boolean
  isPastDue: boolean
}

export function computeDefaultTargetDate(monthsAhead: number, now: Date = new Date()): string {
  return addMonthsToDateStr(getLocalDateStr(now), monthsAhead)
}

export function computeSinkingMonthlySetAside(params: {
  targetAmount: number | null
  currentBalance: number
  targetDate?: string | null
  referenceDate?: Date
}): SinkingSetAsideResult {
  const { targetAmount, currentBalance, targetDate, referenceDate = new Date() } = params

  if (!targetAmount || targetAmount <= 0) {
    return {
      remainingAmount: 0,
      monthsRemaining: null,
      monthlySetAside: null,
      isGoalReached: false,
      isPastDue: false,
    }
  }

  const remainingAmount = Math.max(0, Math.round(targetAmount - currentBalance))
  if (remainingAmount === 0) {
    return {
      remainingAmount: 0,
      monthsRemaining: 0,
      monthlySetAside: 0,
      isGoalReached: true,
      isPastDue: false,
    }
  }

  if (!targetDate) {
    return {
      remainingAmount,
      monthsRemaining: null,
      monthlySetAside: null,
      isGoalReached: false,
      isPastDue: false,
    }
  }

  const refStr = getLocalDateStr(referenceDate)
  const tgtY = Number(targetDate.slice(0, 4))
  const tgtM = Number(targetDate.slice(5, 7))
  const tgtD = Number(targetDate.slice(8, 10))
  const refY = Number(refStr.slice(0, 4))
  const refM = Number(refStr.slice(5, 7))
  const refD = Number(refStr.slice(8, 10))

  const rawMonths = (tgtY - refY) * 12 + (tgtM - refM) + (tgtD > refD ? 1 : 0)
  const isPastDue = targetDate < refStr
  const monthsRemaining = Math.max(1, rawMonths)
  const monthlySetAside = Math.ceil(remainingAmount / monthsRemaining)

  return {
    remainingAmount,
    monthsRemaining,
    monthlySetAside,
    isGoalReached: false,
    isPastDue,
  }
}

// ============================================================================
// F6: Optional "Worth It vs. Impulsif" Reflection Tag & Private Monthly Insight
// ============================================================================

export interface ReflectionInsightResult {
  puasCount: number
  puasAmount: number
  biasaCount: number
  biasaAmount: number
  impulsifCount: number
  impulsifAmount: number
  taggedCount: number
  dailySpendBaseline: number
  /** Impulsif spend translated into Freedom Runway days (1 decimal), 0 if impulsifAmount === 0 or baseline === 0 */
  impulsifRunwayDays: number
}

export function computeReflectionInsight(params: {
  transactions: Transaction[]
  monthKey: string
  currentUid: string
  avgMonthlySpend: number
}): ReflectionInsightResult {
  const { transactions, monthKey, currentUid, avgMonthlySpend } = params

  let puasCount = 0
  let puasAmount = 0
  let biasaCount = 0
  let biasaAmount = 0
  let impulsifCount = 0
  let impulsifAmount = 0
  let ownMonthExpenseTotal = 0

  for (const tx of transactions) {
    if (tx.monthKey !== monthKey || tx.type !== 'expense' || tx.createdByUid !== currentUid) {
      continue
    }
    ownMonthExpenseTotal += tx.amount
    if (tx.reflectionTag === 'puas') {
      puasCount += 1
      puasAmount += tx.amount
    } else if (tx.reflectionTag === 'biasa') {
      biasaCount += 1
      biasaAmount += tx.amount
    } else if (tx.reflectionTag === 'impulsif') {
      impulsifCount += 1
      impulsifAmount += tx.amount
    }
  }

  const taggedCount = puasCount + biasaCount + impulsifCount
  const dailySpendBaseline =
    avgMonthlySpend > 0
      ? avgMonthlySpend / 30
      : ownMonthExpenseTotal > 0
        ? ownMonthExpenseTotal / 30
        : 0

  const impulsifRunwayDays =
    impulsifAmount > 0 && dailySpendBaseline > 0
      ? Math.round((impulsifAmount / dailySpendBaseline) * 10) / 10
      : 0

  return {
    puasCount,
    puasAmount,
    biasaCount,
    biasaAmount,
    impulsifCount,
    impulsifAmount,
    taggedCount,
    dailySpendBaseline,
    impulsifRunwayDays,
  }
}

// ============================================================================
// F7: Monthly "5-Minute Money Date" Recap (Couple Mode) + Private Jajan Pocket
// ============================================================================

export interface NearestSharedGoalInfo {
  pocketId: string
  name: string
  icon: string
  color: string
  balance: number
  targetAmount: number
  remainingAmount: number
  progressPct: number
}

export interface BigShiftInfo {
  kind: 'category' | 'none'
  categoryId: string | null
  /** Signed MoM change: currCatSpend - prevCatSpend (positive = increase, negative = decrease) */
  deltaAmount: number
  pctChange: number | null
  direction: 'up' | 'down' | 'flat'
}

export interface MoneyDateRecapResult {
  monthKey: string
  prevMonthKey: string
  combinedIncome: number
  combinedSpend: number
  combinedSavingsRate: SavingsRateResult
  nearestSharedGoal: NearestSharedGoalInfo | null
  bigShift: BigShiftInfo
  /** Current user's own private pockets only — never exposes partner's private pockets */
  myPrivateJajanPockets: Array<{ pocket: Pocket; balance: number; monthExpense: number }>
}

export function computeMoneyDateRecap(params: {
  user: UserDoc
  pockets: Pocket[]
  transactions: Transaction[]
  monthKey: string
}): MoneyDateRecapResult | null {
  const { user, pockets, transactions, monthKey } = params
  if (!user.couple.coupleId) return null

  const prevMonthKey = shiftMonthKey(monthKey, -1)
  const combinedPockets = filterPocketsByScope(pockets, 'combined', user.uid)
  const combinedIds = new Set(combinedPockets.map((p) => p.id))

  let combinedIncome = 0
  let currExpense = 0
  let currRefund = 0
  const currCatExp: Record<string, number> = {}
  const currCatRef: Record<string, number> = {}
  const prevCatExp: Record<string, number> = {}
  const prevCatRef: Record<string, number> = {}

  for (const tx of transactions) {
    if (!combinedIds.has(tx.pocketId)) continue
    if (tx.monthKey === monthKey) {
      if (tx.type === 'income') {
        combinedIncome += tx.amount
      } else if (tx.type === 'expense') {
        currExpense += tx.amount
        currCatExp[tx.categoryId] = (currCatExp[tx.categoryId] ?? 0) + tx.amount
      } else if (tx.type === 'refund') {
        currRefund += tx.amount
        currCatRef[tx.categoryId] = (currCatRef[tx.categoryId] ?? 0) + tx.amount
      }
    } else if (tx.monthKey === prevMonthKey) {
      if (tx.type === 'expense') {
        prevCatExp[tx.categoryId] = (prevCatExp[tx.categoryId] ?? 0) + tx.amount
      } else if (tx.type === 'refund') {
        prevCatRef[tx.categoryId] = (prevCatRef[tx.categoryId] ?? 0) + tx.amount
      }
    }
  }

  const combinedSpend = Math.max(0, currExpense - currRefund)
  const combinedSavingsRate = computeSavingsRate(combinedIncome, combinedSpend)

  // Nearest Shared Goal
  const sharedGoals = combinedPockets.filter(
    (p) => p.mode === 'goal' && p.visibility === 'shared' && p.targetAmount && p.targetAmount > 0,
  )
  const goalCandidates =
    sharedGoals.length > 0
      ? sharedGoals
      : combinedPockets.filter((p) => p.mode === 'goal' && p.targetAmount && p.targetAmount > 0)

  let nearestSharedGoal: NearestSharedGoalInfo | null = null
  if (goalCandidates.length > 0) {
    const scoredGoals = goalCandidates.map((p) => {
      const m = computePocketMetrics(p, transactions, monthKey, user.uid)
      const targetAmount = p.targetAmount!
      const remainingAmount = Math.max(0, targetAmount - m.balance)
      const progressPct = m.progressPct ?? Math.max(0, Math.round((m.balance / targetAmount) * 100))
      return {
        pocket: p,
        info: {
          pocketId: p.id,
          name: p.name,
          icon: p.icon,
          color: p.color,
          balance: m.balance,
          targetAmount,
          remainingAmount,
          progressPct,
        },
      }
    })

    const incomplete = scoredGoals.filter((g) => g.info.progressPct < 100)
    const pool = incomplete.length > 0 ? incomplete : scoredGoals
    pool.sort((a, b) => {
      if (b.info.progressPct !== a.info.progressPct) {
        return b.info.progressPct - a.info.progressPct
      }
      if (a.info.remainingAmount !== b.info.remainingAmount) {
        return a.info.remainingAmount - b.info.remainingAmount
      }
      return a.pocket.createdAt - b.pocket.createdAt
    })
    nearestSharedGoal = pool[0].info
  }

  // 1 Big Shift This Month
  const allCatIds = new Set([
    ...Object.keys(currCatExp),
    ...Object.keys(currCatRef),
    ...Object.keys(prevCatExp),
    ...Object.keys(prevCatRef),
  ])

  let bestCat: string | null = null
  let bestAbs = 0
  let bestDelta = 0
  let bestPrev = 0

  for (const catId of Array.from(allCatIds).sort()) {
    const curr = Math.max(0, (currCatExp[catId] ?? 0) - (currCatRef[catId] ?? 0))
    const prev = Math.max(0, (prevCatExp[catId] ?? 0) - (prevCatRef[catId] ?? 0))
    const delta = curr - prev
    const absDelta = Math.abs(delta)
    if (absDelta > bestAbs) {
      bestAbs = absDelta
      bestCat = catId
      bestDelta = delta
      bestPrev = prev
    }
  }

  const bigShift: BigShiftInfo =
    bestCat !== null && bestAbs > 0
      ? {
          kind: 'category',
          categoryId: bestCat,
          deltaAmount: bestDelta,
          pctChange: bestPrev > 0 ? Math.round((bestDelta / bestPrev) * 100) || 0 : null,
          direction: bestDelta > 0 ? 'up' : 'down',
        }
      : {
          kind: 'none',
          categoryId: null,
          deltaAmount: 0,
          pctChange: null,
          direction: 'flat',
        }

  // My Private Jajan Pockets (strictly own private pockets)
  const modeRank = (m: PocketMode): number => (m === 'budget' ? 0 : m === 'wallet' ? 1 : 2)
  const myPrivateJajanPockets = pockets
    .filter((p) => !p.archived && p.ownerUid === user.uid && p.visibility === 'private')
    .sort((a, b) => modeRank(a.mode) - modeRank(b.mode) || a.createdAt - b.createdAt)
    .map((p) => {
      const m = computePocketMetrics(p, transactions, monthKey, user.uid)
      return {
        pocket: p,
        balance: m.balance,
        monthExpense: m.monthExpense,
      }
    })

  return {
    monthKey,
    prevMonthKey,
    combinedIncome,
    combinedSpend,
    combinedSavingsRate,
    nearestSharedGoal,
    bigShift,
    myPrivateJajanPockets,
  }
}
