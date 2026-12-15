import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Download, Lock, TrendingDown, TrendingUp, X } from 'lucide-react'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import EntityIcon from '../components/EntityIcon'
import FreedomRunwayCard from '../components/FreedomRunwayCard'
import MoneyDateCard from '../components/MoneyDateCard'
import ReflectionInsightCard from '../components/ReflectionInsightCard'
import SavingsCompoundingCard from '../components/SavingsCompoundingCard'
import { formatCompactIdr, formatIdr } from '../lib/currency'
import { formatDateGroupLabel, formatMonthLabel, getMonthKey } from '../lib/date'
import {
  computeFreedomRunway,
  computeMoneyDateRecap,
  computeReflectionInsight,
  computeSavingsRate,
} from '../lib/financialCraft'
import { ALL_DEFAULT_CATEGORIES, getCategoryLabel } from '../lib/i18n'
import { filterPocketsByScope } from '../lib/pocketMath'
import { isProActive } from '../services/billingService'
import type { Category, CoupleScope, Locale, Pocket, Transaction, UserDoc } from '../types/models'

interface RingkasanPageProps {
  user: UserDoc
  pockets: Pocket[]
  transactions: Transaction[]
  customCategories: Category[]
  scope: CoupleScope
  viewYear: number
  viewMonth: number
  hideAmounts: boolean
  locale: Locale
  onOpenUpgrade: () => void
  onCreatePrivateJajan?: () => void
  onGoToPockets?: () => void
  initialSectionTab?: 'grafik' | 'insight'
}

type ViewMode = 'monthly' | 'yearly'

/**
 * Free users may only inspect the current real calendar month + 2 preceding calendar months.
 * Any month >= 3 calendar months prior to `now` is locked unless `hasPro` is true.
 */
export function isMonthLockedForFree(
  targetYear: number,
  targetMonthIndex: number,
  hasPro: boolean,
  now: Date = new Date(),
): boolean {
  if (hasPro) return false
  const currentTotalMonths = now.getFullYear() * 12 + (now.getMonth() + 1)
  const targetTotalMonths = targetYear * 12 + (targetMonthIndex + 1)
  return currentTotalMonths - targetTotalMonths >= 3
}

export default function RingkasanPage({
  user,
  pockets,
  transactions,
  customCategories,
  scope,
  viewYear,
  viewMonth,
  hideAmounts,
  locale,
  onOpenUpgrade,
  onCreatePrivateJajan,
  onGoToPockets,
  initialSectionTab = 'grafik',
}: RingkasanPageProps) {
  const isEn = locale === 'en'
  const hasPro = isProActive(user)
  const monthKey = getMonthKey(viewYear, viewMonth)

  const [viewMode, setViewMode] = useState<ViewMode>('monthly')
  const [sectionTab, setSectionTab] = useState<'grafik' | 'insight'>(initialSectionTab)
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)

  // Reset selected category drilldown whenever scope, date, or view mode changes
  useEffect(() => {
    setSelectedCategoryId(null)
  }, [viewMode, viewYear, viewMonth, scope])

  // Close drilldown on Escape key
  useEffect(() => {
    if (!selectedCategoryId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCategoryId(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedCategoryId])

  const allCategories = useMemo(
    () => [...ALL_DEFAULT_CATEGORIES, ...customCategories],
    [customCategories],
  )
  const categoryMap = useMemo(
    () => Object.fromEntries(allCategories.map((c) => [c.id, c])),
    [allCategories],
  )

  const visiblePockets = useMemo(
    () => filterPocketsByScope(pockets, scope, user.uid),
    [pockets, scope, user.uid],
  )
  const visibleIds = useMemo(
    () => new Set(visiblePockets.map((p) => p.id)),
    [visiblePockets],
  )
  const pocketMap = useMemo(
    () => Object.fromEntries(visiblePockets.map((p) => [p.id, p])),
    [visiblePockets],
  )

  const isViewedMonthLocked = isMonthLockedForFree(viewYear, viewMonth, hasPro)

  // Monthly aggregates
  const monthExpenses = useMemo(
    () =>
      isViewedMonthLocked
        ? []
        : transactions.filter(
            (tx) => tx.monthKey === monthKey && tx.type === 'expense' && visibleIds.has(tx.pocketId),
          ),
    [transactions, monthKey, visibleIds, isViewedMonthLocked],
  )

  const monthIncome = useMemo(
    () =>
      isViewedMonthLocked
        ? 0
        : transactions
            .filter((tx) => tx.monthKey === monthKey && tx.type === 'income' && visibleIds.has(tx.pocketId))
            .reduce((s, tx) => s + tx.amount, 0),
    [transactions, monthKey, visibleIds, isViewedMonthLocked],
  )

  const totalSpend = useMemo(
    () => monthExpenses.reduce((s, tx) => s + tx.amount, 0),
    [monthExpenses],
  )

  const monthRefund = useMemo(
    () =>
      isViewedMonthLocked
        ? 0
        : transactions
            .filter((tx) => tx.monthKey === monthKey && tx.type === 'refund' && visibleIds.has(tx.pocketId))
            .reduce((s, tx) => s + tx.amount, 0),
    [transactions, monthKey, visibleIds, isViewedMonthLocked],
  )

  // Previous calendar month for MoM comparison
  const prevMonthInfo = useMemo(() => {
    const prevDate = new Date(viewYear, viewMonth - 1, 1)
    const prevYear = prevDate.getFullYear()
    const prevMonthIndex = prevDate.getMonth()
    const prevKey = getMonthKey(prevYear, prevMonthIndex)
    const prevLabel = prevDate.toLocaleDateString(isEn ? 'en-US' : 'id-ID', {
      month: 'short',
      year: 'numeric',
    })
    const locked = isMonthLockedForFree(prevYear, prevMonthIndex, hasPro)
    if (locked || isViewedMonthLocked) {
      return { prevKey, prevLabel, locked: true, prevSpend: 0, prevIncome: 0 }
    }
    let prevSpend = 0
    let prevIncome = 0
    for (const tx of transactions) {
      if (tx.monthKey !== prevKey || !visibleIds.has(tx.pocketId)) continue
      if (tx.type === 'expense') prevSpend += tx.amount
      else if (tx.type === 'income') prevIncome += tx.amount
    }
    return { prevKey, prevLabel, locked: false, prevSpend, prevIncome }
  }, [viewYear, viewMonth, hasPro, isViewedMonthLocked, transactions, visibleIds, isEn])

  // 6-month trend bars (with real-calendar 3-month Free boundary)
  const trendBars = useMemo(() => {
    const bars: { key: string; label: string; total: number; locked: boolean }[] = []
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(viewYear, viewMonth - offset, 1)
      const y = d.getFullYear()
      const m = d.getMonth()
      const k = getMonthKey(y, m)
      const lbl = d.toLocaleDateString(isEn ? 'en-US' : 'id-ID', { month: 'short' })
      const locked = isMonthLockedForFree(y, m, hasPro)
      const tot = locked
        ? 0
        : transactions
            .filter((tx) => tx.monthKey === k && tx.type === 'expense' && visibleIds.has(tx.pocketId))
            .reduce((s, tx) => s + tx.amount, 0)
      bars.push({ key: k, label: lbl, total: tot, locked })
    }
    return bars
  }, [transactions, viewYear, viewMonth, visibleIds, isEn, hasPro])

  const maxTrend = Math.max(...trendBars.map((b) => b.total), 1)

  // 12-month yearly view (Jan–Dec of viewYear)
  const yearlyData = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, m) => {
      const d = new Date(viewYear, m, 1)
      const key = getMonthKey(viewYear, m)
      const label = d.toLocaleDateString(isEn ? 'en-US' : 'id-ID', { month: 'short' })
      const locked = isMonthLockedForFree(viewYear, m, hasPro)
      return { monthIndex: m, key, label, locked, income: 0, expense: 0, refund: 0 }
    })

    const monthByKey = new Map(months.map((m) => [m.key, m]))
    const includedKeys = new Set(months.filter((m) => !m.locked).map((m) => m.key))

    for (const tx of transactions) {
      if (!includedKeys.has(tx.monthKey) || !visibleIds.has(tx.pocketId)) continue
      const bucket = monthByKey.get(tx.monthKey)
      if (!bucket) continue
      if (tx.type === 'expense') bucket.expense += tx.amount
      else if (tx.type === 'income') bucket.income += tx.amount
      else if (tx.type === 'refund') bucket.refund += tx.amount
    }

    const yearlyIncome = months.reduce((s, m) => s + m.income, 0)
    const yearlyExpense = months.reduce((s, m) => s + m.expense, 0)
    const yearlyRefund = months.reduce((s, m) => s + m.refund, 0)
    const yearlyNet = yearlyIncome - yearlyExpense
    const maxYearlyBar = Math.max(...months.map((m) => m.expense), 1)
    const activeUnlockedMonthsCount = Math.max(
      1,
      months.filter((m) => !m.locked && (m.income > 0 || m.expense > 0)).length,
    )

    return {
      months,
      includedKeys,
      yearlyIncome,
      yearlyExpense,
      yearlyRefund,
      yearlyNet,
      maxYearlyBar,
      activeUnlockedMonthsCount,
      isFullYearLocked: includedKeys.size === 0,
    }
  }, [viewYear, isEn, hasPro, transactions, visibleIds])

  // Active period expenses (respecting viewMode, Free lock, and Couple scope)
  const periodExpenses = useMemo(() => {
    if (viewMode === 'monthly') return monthExpenses
    if (yearlyData.isFullYearLocked) return []
    return transactions.filter(
      (tx) =>
        yearlyData.includedKeys.has(tx.monthKey) &&
        tx.type === 'expense' &&
        visibleIds.has(tx.pocketId),
    )
  }, [viewMode, monthExpenses, yearlyData, transactions, visibleIds])

  const periodIncome = viewMode === 'monthly' ? monthIncome : yearlyData.yearlyIncome
  const periodSpend = viewMode === 'monthly' ? totalSpend : yearlyData.yearlyExpense
  const periodRefund = viewMode === 'monthly' ? monthRefund : yearlyData.yearlyRefund
  const periodNetSpend = Math.max(0, periodSpend - periodRefund)
  const isPeriodLocked =
    viewMode === 'monthly' ? isViewedMonthLocked : yearlyData.isFullYearLocked

  const savingsRate = useMemo(
    () => computeSavingsRate(periodIncome, periodNetSpend),
    [periodIncome, periodNetSpend],
  )

  const monthlyNetSavingsForCompounding =
    viewMode === 'monthly'
      ? periodIncome - periodNetSpend
      : Math.round((yearlyData.yearlyIncome - periodNetSpend) / yearlyData.activeUnlockedMonthsCount)

  const showMoneyDate =
    viewMode === 'monthly' &&
    !isPeriodLocked &&
    Boolean(user.couple.coupleId) &&
    scope !== 'partner'

  const moneyDateRecap = useMemo(
    () =>
      showMoneyDate
        ? computeMoneyDateRecap({ user, pockets, transactions, monthKey })
        : null,
    [showMoneyDate, user, pockets, transactions, monthKey],
  )

  // Category Breakdown with transaction counts (orphan/deleted categoryIds fall back to 'lainnya')
  const catBreakdown = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>()
    for (const tx of periodExpenses) {
      const resolvedId = categoryMap[tx.categoryId] ? tx.categoryId : 'lainnya'
      const prev = totals.get(resolvedId) || { total: 0, count: 0 }
      totals.set(resolvedId, { total: prev.total + tx.amount, count: prev.count + 1 })
    }
    return allCategories
      .map((c) => {
        const entry = totals.get(c.id)
        return {
          ...c,
          total: entry?.total || 0,
          count: entry?.count || 0,
        }
      })
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total)
  }, [periodExpenses, allCategories, categoryMap])

  const maxCat = catBreakdown[0]?.total || 1

  // Drilldown transactions for tapped category
  const drilldownCategory = selectedCategoryId ? categoryMap[selectedCategoryId] : undefined
  const drilldownTransactions = useMemo(() => {
    if (!selectedCategoryId) return []
    return periodExpenses
      .filter((tx) => {
        const resolvedId = categoryMap[tx.categoryId] ? tx.categoryId : 'lainnya'
        return resolvedId === selectedCategoryId
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  }, [periodExpenses, selectedCategoryId, categoryMap])

  const drilldownTotal = useMemo(
    () => drilldownTransactions.reduce((s, tx) => s + tx.amount, 0),
    [drilldownTransactions],
  )

  function handleExportExcel() {
    if (!hasPro) {
      onOpenUpgrade()
      return
    }
    const targetRows = transactions
      .filter((tx) => {
        if (!visibleIds.has(tx.pocketId)) return false
        if (viewMode === 'yearly') return yearlyData.includedKeys.has(tx.monthKey)
        return tx.monthKey === monthKey
      })
      .map((tx) => {
        const cat = allCategories.find((c) => c.id === tx.categoryId)
        const pocket = pocketMap[tx.pocketId]
        return {
          Date: tx.date,
          Pocket: pocket ? pocket.name : tx.pocketId,
          Type: tx.type,
          Category: cat ? getCategoryLabel(cat, locale) : tx.categoryId,
          Note: tx.note || '-',
          Amount_IDR: tx.amount,
        }
      })
    if (!targetRows.length) {
      toast.error(isEn ? 'No transactions to export' : 'Tidak ada transaksi untuk diexport')
      return
    }
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(targetRows), 'Transactions')
    XLSX.writeFile(wb, viewMode === 'yearly' ? `Expense-${viewYear}.xlsx` : `Expense-${monthKey}.xlsx`)
    toast.success('Excel downloaded')
  }

  function renderMoMDelta(curr: number, prev: number, kind: 'expense' | 'income') {
    if (prev === 0 && curr === 0) {
      return {
        badge: isEn ? 'No data last month' : 'Belum ada data bulan lalu',
        delta: formatIdr(0, hideAmounts),
        tone: 'neutral' as const,
      }
    }
    if (prev === 0 && curr > 0) {
      return {
        badge: isEn ? 'New this month' : 'Baru bulan ini',
        delta: `+${formatIdr(curr, hideAmounts)}`,
        tone: kind === 'income' ? ('good' as const) : ('neutral' as const),
      }
    }
    const diff = curr - prev
    const pct = Math.round((diff / prev) * 100)
    if (pct === 0) {
      return {
        badge: isEn ? 'Same as last month' : 'Sama dengan bulan lalu',
        delta: formatIdr(0, hideAmounts),
        tone: 'neutral' as const,
      }
    }
    if (kind === 'expense') {
      if (pct < 0) {
        return {
          badge: isEn
            ? `${Math.abs(pct)}% lower than last month`
            : `Lebih hemat ${Math.abs(pct)}% dari bulan lalu`,
          delta: `-${formatIdr(Math.abs(diff), hideAmounts)}`,
          tone: 'good' as const,
        }
      }
      return {
        badge: isEn
          ? `${pct}% higher than last month`
          : `Naik +${pct}% dari bulan lalu`,
        delta: `+${formatIdr(diff, hideAmounts)}`,
        tone: 'warn' as const,
      }
    }
    if (pct > 0) {
      return {
        badge: isEn ? `Up +${pct}% vs last month` : `Naik +${pct}% dari bulan lalu`,
        delta: `+${formatIdr(diff, hideAmounts)}`,
        tone: 'good' as const,
      }
    }
    return {
      badge: isEn
        ? `Down ${Math.abs(pct)}% vs last month`
        : `Turun ${Math.abs(pct)}% dari bulan lalu`,
      delta: `-${formatIdr(Math.abs(diff), hideAmounts)}`,
      tone: 'warn' as const,
    }
  }

  const spendMom = renderMoMDelta(totalSpend, prevMonthInfo.prevSpend, 'expense')
  const incomeMom = renderMoMDelta(monthIncome, prevMonthInfo.prevIncome, 'income')

  const runway = useMemo(
    () =>
      computeFreedomRunway({
        pockets,
        transactions,
        scope,
        monthKey,
        currentUid: user.uid,
      }),
    [pockets, transactions, scope, monthKey, user.uid],
  )

  const reflectionInsight = useMemo(
    () =>
      scope === 'self'
        ? computeReflectionInsight({
            transactions,
            monthKey,
            currentUid: user.uid,
            avgMonthlySpend: runway.avgMonthlySpend,
          })
        : null,
    [scope, transactions, monthKey, user.uid, runway.avgMonthlySpend],
  )

  return (
    <div className="space-y-4">
      {/* Clean 2-Tab Sub-Navigation: Grafik (Charts) vs Insight (Psychology of Money) */}
      <div className="flex rounded-xl border border-[var(--border)] bg-[var(--muted)] p-1">
        <button
          type="button"
          onClick={() => setSectionTab('grafik')}
          className={`min-h-[40px] flex-1 rounded-lg px-3 text-xs font-bold transition ${
            sectionTab === 'grafik'
              ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {isEn ? 'Charts & Categories' : 'Grafik & Kategori'}
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('insight')}
          className={`min-h-[40px] flex-1 rounded-lg px-3 text-xs font-bold transition ${
            sectionTab === 'insight'
              ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {isEn ? 'Insights & Goals' : 'Insight & Target'}
        </button>
      </div>

      {sectionTab === 'insight' ? (
        <div className="space-y-4">
          <FreedomRunwayCard runway={runway} hideAmounts={hideAmounts} locale={locale} />
          <SavingsCompoundingCard
            savingsRate={savingsRate}
            monthlyNetSavingsForCompounding={monthlyNetSavingsForCompounding}
            isYearly={viewMode === 'yearly'}
            hideAmounts={hideAmounts}
            locale={locale}
          />
          {scope === 'self' && reflectionInsight && reflectionInsight.taggedCount > 0 && (
            <ReflectionInsightCard
              insight={reflectionInsight}
              hideAmounts={hideAmounts}
              locale={locale}
            />
          )}
          {showMoneyDate && moneyDateRecap && (
            <MoneyDateCard
              recap={moneyDateRecap}
              allCategories={allCategories}
              hideAmounts={hideAmounts}
              locale={locale}
              onCreatePrivateJajan={onCreatePrivateJajan}
              onGoToPockets={onGoToPockets}
            />
          )}
        </div>
      ) : (
        <>
          {/* Monthly vs 12-Month Yearly Toggle */}
          <div className="flex rounded-xl border border-[var(--border)] bg-[var(--muted)] p-1">
        <button
          type="button"
          onClick={() => setViewMode('monthly')}
          className={`min-h-[44px] flex-1 rounded-xl px-3 text-xs font-extrabold transition ${
            viewMode === 'monthly'
              ? 'bg-[var(--surface)] text-[var(--rose)] shadow-xs'
              : 'text-[var(--ink-mid)] hover:text-[var(--ink)]'
          }`}
        >
          {isEn ? 'Monthly' : 'Bulanan'}
        </button>
        <button
          type="button"
          onClick={() => setViewMode('yearly')}
          className={`min-h-[44px] flex-1 rounded-xl px-3 text-xs font-extrabold transition ${
            viewMode === 'yearly'
              ? 'bg-[var(--surface)] text-[var(--rose)] shadow-xs'
              : 'text-[var(--ink-mid)] hover:text-[var(--ink)]'
          }`}
        >
          {isEn ? `12-Month (${viewYear})` : `Tahunan 12 Bulan (${viewYear})`}
        </button>
      </div>

      {/* Period Summary Cards */}
      {isPeriodLocked ? (
        <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--gold-light)] text-2xl">
            🔒
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-black text-[var(--ink)]">
              {viewMode === 'yearly'
                ? isEn
                  ? `${viewYear} Archive Requires Pro`
                  : `Riwayat Tahun ${viewYear} Khusus Pro`
                : isEn
                  ? 'Analytics Older Than 3 Months Require Pro'
                  : 'Riwayat Lebih Dari 3 Bulan Khusus Pro'}
            </h3>
            <p className="text-xs font-medium text-[var(--ink-mid)]">
              {isEn
                ? 'Free includes the last 3 real calendar months. Upgrade to Pro (1 Pro = 2 Accounts) to unlock full history.'
                : 'Paket Gratis mencakup 3 bulan kalender terakhir. Upgrade Pro (1 Pro = 2 Akun) untuk membuka seluruh riwayat.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenUpgrade}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-5 text-xs font-extrabold text-[var(--primary-foreground)] shadow-xs active:scale-95 transition"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{isEn ? 'Upgrade to Pro' : 'Upgrade ke Pro'}</span>
          </button>
        </section>
      ) : (
        <>
          {viewMode === 'monthly' ? (
            <section className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-4">
                <p className="text-[11px] font-bold uppercase text-[var(--ink-mid)]">
                  {isEn ? 'Income' : 'Pemasukan'}
                </p>
                <p className="mt-1 text-base font-black text-[var(--sage)] tabular-nums break-words">
                  {formatIdr(monthIncome, hideAmounts)}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-4">
                <p className="text-[11px] font-bold uppercase text-[var(--ink-mid)]">
                  {isEn ? 'Expenses' : 'Pengeluaran'}
                </p>
                <p className="mt-1 text-base font-black text-[var(--rose)] tabular-nums break-words">
                  {formatIdr(totalSpend, hideAmounts)}
                </p>
              </div>
            </section>
          ) : (
            <section className="space-y-2.5">
              {!hasPro && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold-light)]/70 px-3.5 py-2.5">
                  <p className="text-xs font-bold text-[var(--warning-ink)]">
                    {isEn
                      ? 'Free: counting unlocked months in the last 3 calendar months only.'
                      : 'Gratis: hanya menghitung bulan aktif dalam 3 bulan kalender terakhir.'}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenUpgrade}
                    className="min-h-[44px] shrink-0 rounded-xl bg-[var(--ink)] px-3 text-xs font-extrabold text-[var(--primary-foreground)]"
                  >
                    Pro
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-4">
                  <p className="text-[11px] font-bold uppercase text-[var(--ink-mid)]">
                    {isEn ? `${viewYear} Income` : `Pemasukan ${viewYear}`}
                  </p>
                  <p className="mt-1 text-base font-black text-[var(--sage)] tabular-nums break-words">
                    {formatIdr(yearlyData.yearlyIncome, hideAmounts)}
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-4">
                  <p className="text-[11px] font-bold uppercase text-[var(--ink-mid)]">
                    {isEn ? `${viewYear} Expenses` : `Pengeluaran ${viewYear}`}
                  </p>
                  <p className="mt-1 text-base font-black text-[var(--rose)] tabular-nums break-words">
                    {formatIdr(yearlyData.yearlyExpense, hideAmounts)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-4 py-3.5">
                <span className="text-xs font-extrabold text-[var(--ink-mid)]">
                  {isEn ? `${viewYear} Net Savings` : `Selisih Bersih ${viewYear}`}
                </span>
                <span
                  className={`text-base font-black tabular-nums ${
                    yearlyData.yearlyNet >= 0 ? 'text-[var(--sage)]' : 'text-[var(--rose)]'
                  }`}
                >
                  {yearlyData.yearlyNet > 0 ? '+' : ''}
                  {formatIdr(yearlyData.yearlyNet, hideAmounts)}
                </span>
              </div>
            </section>
          )}

          {/* MoM Insight Comparison (Monthly Mode) */}
          {viewMode === 'monthly' && (
            <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[var(--ink)]">
                  {isEn ? 'Month-over-Month Insight' : 'Perbandingan Bulan Lalu'}
                </h3>
                <span className="text-[11px] font-bold text-[var(--ink-mid)]">
                  vs {prevMonthInfo.prevLabel}
                </span>
              </div>

              {prevMonthInfo.locked ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold-light)]/60 px-3.5 py-2.5">
                  <span className="text-xs font-bold text-[var(--warning-ink)]">
                    🔒{' '}
                    {isEn
                      ? `${prevMonthInfo.prevLabel} comparison requires Pro`
                      : `Perbandingan dengan ${prevMonthInfo.prevLabel} khusus Pro`}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenUpgrade}
                    className="min-h-[44px] shrink-0 rounded-xl bg-[var(--ink)] px-3 text-xs font-extrabold text-[var(--primary-foreground)]"
                  >
                    Upgrade
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {/* Expenses MoM */}
                  <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--cream)] p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase text-[var(--ink-mid)]">
                        {isEn ? 'Spending' : 'Pengeluaran'}
                      </span>
                      <span className="text-xs font-black text-[var(--ink)] tabular-nums">
                        {spendMom.delta}
                      </span>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                        spendMom.tone === 'good'
                          ? 'bg-[var(--sage-light)] text-[var(--success-ink)]'
                          : spendMom.tone === 'warn'
                            ? 'bg-[var(--rose-light)] text-[var(--rose)]'
                            : 'bg-[var(--canvas)] text-[var(--ink-mid)]'
                      }`}
                    >
                      {spendMom.tone === 'good' && <TrendingDown className="h-3.5 w-3.5" />}
                      {spendMom.tone === 'warn' && <TrendingUp className="h-3.5 w-3.5" />}
                      <span>{spendMom.badge}</span>
                    </div>
                  </div>

                  {/* Income MoM */}
                  <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--cream)] p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase text-[var(--ink-mid)]">
                        {isEn ? 'Income' : 'Pemasukan'}
                      </span>
                      <span className="text-xs font-black text-[var(--ink)] tabular-nums">
                        {incomeMom.delta}
                      </span>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                        incomeMom.tone === 'good'
                          ? 'bg-[var(--sage-light)] text-[var(--success-ink)]'
                          : incomeMom.tone === 'warn'
                            ? 'bg-[var(--rose-light)] text-[var(--rose)]'
                            : 'bg-[var(--canvas)] text-[var(--ink-mid)]'
                      }`}
                    >
                      {incomeMom.tone === 'good' && <TrendingUp className="h-3.5 w-3.5" />}
                      {incomeMom.tone === 'warn' && <TrendingDown className="h-3.5 w-3.5" />}
                      <span>{incomeMom.badge}</span>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Period Empty State when both Spend & Income are 0 */}
          {periodSpend === 0 && periodIncome === 0 && (
            <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center space-y-2.5">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--rose-light)] text-2xl">
                📊
              </div>
              <h3 className="text-sm font-extrabold text-[var(--ink)]">
                {scope === 'partner'
                  ? isEn
                    ? 'No partner activity in this period'
                    : 'Belum ada aktivitas pasangan di periode ini'
                  : isEn
                    ? 'No transactions in this period yet'
                    : 'Belum ada transaksi di periode ini'}
              </h3>
              <p className="text-xs font-medium text-[var(--ink-mid)]">
                {scope === 'partner'
                  ? isEn
                    ? 'Shared and Partner-View transactions from your partner will appear in charts here.'
                    : 'Transaksi di pocket Bersama & Pasangan Lihat akan muncul di grafik ini.'
                  : isEn
                    ? 'Log an expense or income with + below to see category insights and trends.'
                    : 'Catat pengeluaran atau pemasukan lewat tombol + di bawah untuk melihat grafik & kategori.'}
              </p>
            </section>
          )}
        </>
      )}

      {/* Trend Chart: 6-Month (Monthly) vs 12-Month (Yearly) */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-[var(--ink)]">
            {viewMode === 'yearly'
              ? isEn
                ? `12-Month Spending (${viewYear})`
                : `Pengeluaran 12 Bulan (${viewYear})`
              : isEn
                ? '6-Month Spending Trend'
                : 'Tren Pengeluaran 6 Bulan'}
          </h3>
          {!hasPro && (
            <span className="shrink-0 rounded-full bg-[var(--rose-pale)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--rose)]">
              {isEn ? 'Free: 3 cal. mos' : 'Gratis: 3 bln kalender'}
            </span>
          )}
        </div>

        {viewMode === 'monthly' ? (
          <div className="flex items-end justify-between gap-2 h-28 pt-3">
            {trendBars.map((b) => {
              const hPct = b.total > 0 ? Math.max(12, Math.round((b.total / maxTrend) * 100)) : 6
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => {
                    if (b.locked) onOpenUpgrade()
                  }}
                  disabled={!b.locked}
                  aria-label={
                    b.locked
                      ? `${b.label} (${isEn ? 'Locked — Upgrade to Pro' : 'Terkunci — Upgrade Pro'})`
                      : b.label
                  }
                  className="flex min-w-0 flex-1 flex-col items-center gap-1.5 h-full justify-end disabled:cursor-default"
                >
                  <span className="text-[10px] font-bold text-[var(--ink-mid)] tabular-nums">
                    {b.locked ? '🔒' : b.total > 0 ? formatCompactIdr(b.total, hideAmounts) : '-'}
                  </span>
                  <div
                    className="w-full max-w-[32px] rounded-t-lg transition-all"
                    style={{
                      height: `${b.locked ? 20 : hPct}%`,
                      backgroundColor: b.locked
                        ? 'var(--canvas)'
                        : b.key === monthKey
                          ? 'var(--rose)'
                          : 'var(--rose-light)',
                    }}
                  />
                  <span className="text-[10px] font-bold text-[var(--ink-mid)]">{b.label}</span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="flex items-end justify-between gap-1 h-32 pt-3">
            {yearlyData.months.map((m) => {
              const hPct =
                m.expense > 0
                  ? Math.max(12, Math.round((m.expense / yearlyData.maxYearlyBar) * 100))
                  : 6
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    if (m.locked) onOpenUpgrade()
                  }}
                  disabled={!m.locked}
                  aria-label={
                    m.locked
                      ? `${m.label} ${viewYear} (${isEn ? 'Locked — Upgrade to Pro' : 'Terkunci — Upgrade Pro'})`
                      : `${m.label} ${viewYear}`
                  }
                  className="flex min-w-0 flex-1 flex-col items-center gap-1 h-full justify-end disabled:cursor-default"
                >
                  <span className="w-full truncate text-center text-[9px] font-bold text-[var(--ink-mid)] tabular-nums">
                    {m.locked ? '🔒' : m.expense > 0 ? formatCompactIdr(m.expense, hideAmounts) : '-'}
                  </span>
                  <div
                    className="w-full max-w-[20px] rounded-t-md transition-all"
                    style={{
                      height: `${m.locked ? 18 : hPct}%`,
                      backgroundColor: m.locked
                        ? 'var(--canvas)'
                        : m.key === monthKey
                          ? 'var(--rose)'
                          : 'var(--rose-light)',
                    }}
                  />
                  <span className="w-full truncate text-center text-[9px] font-bold text-[var(--ink-mid)]">
                    {m.label}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Category Breakdown (Interactive Tap-a-Category Drilldown) */}
      {!isPeriodLocked && (
        <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[var(--ink)]">
              {isEn ? 'By Category' : 'Per Kategori'}
            </h3>
            {catBreakdown.length > 0 && (
              <span className="text-[11px] font-bold text-[var(--ink-mid)]">
                {isEn ? 'Tap row for details' : 'Ketuk untuk detail'}
              </span>
            )}
          </div>

          {catBreakdown.length === 0 ? (
            <div className="rounded-2xl bg-[var(--cream)] px-4 py-5 text-center space-y-1">
              <p className="text-xs font-bold text-[var(--ink-mid)]">
                {viewMode === 'yearly'
                  ? isEn
                    ? `No expenses recorded in ${viewYear}`
                    : `Belum ada pengeluaran di ${viewYear}`
                  : isEn
                    ? 'No expenses this month'
                    : 'Belum ada pengeluaran bulan ini'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {catBreakdown.map((c) => {
                const sharePct = periodSpend > 0 ? Math.round((c.total / periodSpend) * 100) : 0
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(c.id)}
                    className="w-full min-h-[44px] rounded-xl px-2.5 py-2 text-left hover:bg-[var(--rose-pale)]/55 active:scale-[0.99] transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="flex min-w-0 items-center gap-2 text-[var(--ink)]">
                        <EntityIcon value={c.emoji} color={c.color} size="sm" variant="soft" />
                        <span className="truncate">{getCategoryLabel(c, locale)}</span>
                        <span className="shrink-0 rounded-full bg-[var(--canvas)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--ink-mid)]">
                          {c.count}x · {sharePct}%
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 tabular-nums text-[var(--ink)]">
                        <span>{formatIdr(c.total, hideAmounts)}</span>
                        <ChevronRight className="h-4 w-4 text-[var(--ink-mid)]" />
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--canvas)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.round((c.total / maxCat) * 100)}%`,
                          backgroundColor: c.color,
                        }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Export Button */}
      <button
        type="button"
        onClick={handleExportExcel}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3 text-xs font-extrabold text-[var(--ink)] shadow-2xs active:scale-99 transition"
      >
        {hasPro ? (
          <Download className="h-4 w-4 text-[var(--sage)]" />
        ) : (
          <Lock className="h-4 w-4 text-[var(--gold)]" />
        )}
        <span>
          {viewMode === 'yearly'
            ? isEn
              ? `Export ${viewYear} Excel (.xlsx)`
              : `Export Excel ${viewYear} (.xlsx)`
            : isEn
              ? 'Export Monthly Excel (.xlsx)'
              : 'Export Excel Bulanan (.xlsx)'}
        </span>
        {!hasPro && (
          <span className="rounded-full bg-[var(--gold-light)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--warning-ink)]">
            PRO
          </span>
        )}
      </button>

      {/* Category Drilldown Drawer / Modal */}
      {selectedCategoryId && drilldownCategory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={getCategoryLabel(drilldownCategory, locale)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
          onClick={() => setSelectedCategoryId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-lg sm:max-w-md max-h-[85vh] flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] p-5 pb-safe sm:pb-5 border border-[var(--border)] shadow-2xl space-y-3"
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-[var(--ink-mid)]/30 sm:hidden" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl"
                  style={{ backgroundColor: `${drilldownCategory.color}20` }}
                >
                  {drilldownCategory.emoji}
                </div>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-black text-[var(--ink)]">
                    {getCategoryLabel(drilldownCategory, locale)}
                  </h3>
                  <p className="text-xs font-bold text-[var(--ink-mid)]">
                    {viewMode === 'yearly'
                      ? `${viewYear}`
                      : formatMonthLabel(viewYear, viewMonth, locale)}{' '}
                    · {drilldownTransactions.length} {isEn ? 'entries' : 'transaksi'} ·{' '}
                    <span className="text-[var(--rose)] tabular-nums">
                      {formatIdr(drilldownTotal, hideAmounts)}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCategoryId(null)}
                aria-label={isEn ? 'Close category details' : 'Tutup detail kategori'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {drilldownTransactions.length === 0 ? (
                <p className="py-8 text-center text-xs font-medium text-[var(--ink-mid)]">
                  {isEn ? 'No transactions found' : 'Tidak ada transaksi ditemukan'}
                </p>
              ) : (
                drilldownTransactions.map((tx) => {
                  const pocket = pocketMap[tx.pocketId]
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-xs font-extrabold text-[var(--ink)]">
                          {tx.note || getCategoryLabel(drilldownCategory, locale)}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-[var(--ink-mid)]">
                          <span>{formatDateGroupLabel(tx.date, locale)}</span>
                          {pocket && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5"
                              style={{
                                backgroundColor: `${pocket.color}18`,
                                color: pocket.color,
                              }}
                            >
                              <EntityIcon
                                value={pocket.icon}
                                color={pocket.color}
                                size="xs"
                                variant="plain"
                                className="h-3 w-3"
                              />
                              <span>{pocket.name}</span>
                            </span>
                          )}
                          {pocket?.visibility === 'shared' && (
                            <span className="text-[var(--ink-mid)]">· {tx.createdByName}</span>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-black text-[var(--rose)] tabular-nums">
                        -{formatIdr(tx.amount, hideAmounts)}
                      </span>
                    </div>
                  )
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedCategoryId(null)}
              className="min-h-[44px] w-full rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] text-xs font-extrabold text-[var(--ink)] hover:bg-[var(--rose-pale)] transition"
            >
              {isEn ? 'Close' : 'Tutup'}
            </button>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  )
}
