import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Banknote,
  ChevronDown,
  ReceiptText,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import EntityIcon from '../components/EntityIcon'
import FreedomRunwayCard from '../components/FreedomRunwayCard'
import ReflectionInsightCard from '../components/ReflectionInsightCard'
import { formatCompactIdr, formatIdr } from '../lib/currency'
import { formatDateGroupLabel } from '../lib/date'
import {
  computeFreedomRunway,
  computeReflectionInsight,
  shouldSuggestPaydayRitual,
} from '../lib/financialCraft'
import { ALL_DEFAULT_CATEGORIES, COPY, getCategoryLabel } from '../lib/i18n'
import { computePocketMetrics, filterPocketsByScope } from '../lib/pocketMath'
import type { Category, CoupleScope, Locale, Pocket, Transaction, UserDoc } from '../types/models'

type TypeFilter = 'all' | 'expense' | 'income' | 'transfer'
type SortOption = 'newest' | 'oldest' | 'biggest' | 'smallest'

interface BerandaPageProps {
  pockets: Pocket[]
  transactions: Transaction[]
  customCategories: Category[]
  currentUid: string
  scope: CoupleScope
  monthKey: string
  hideAmounts: boolean
  locale: Locale
  onEditTransaction: (tx: Transaction) => void
  onDeleteTransaction: (tx: Transaction) => void
  onQuickLogClick?: () => void
  user?: UserDoc
  onOpenRitualGajian?: () => void
}

export default function BerandaPage({
  pockets,
  transactions,
  customCategories,
  currentUid,
  scope,
  monthKey,
  hideAmounts,
  locale,
  onEditTransaction,
  onDeleteTransaction,
  onQuickLogClick,
  user,
  onOpenRitualGajian,
}: BerandaPageProps) {
  const t = COPY[locale]
  const [selectedPocketId, setSelectedPocketId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [showFilter, setShowFilter] = useState(false)
  const [showInsightsDrawer, setShowInsightsDrawer] = useState(false)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [catFilter, setCatFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortOption>('newest')

  useEffect(() => {
    if (!showFilter) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowFilter(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showFilter])

  const runway = useMemo(
    () => computeFreedomRunway({ pockets, transactions, scope, monthKey, currentUid }),
    [pockets, transactions, scope, monthKey, currentUid],
  )

  const reflectionInsight = useMemo(
    () =>
      scope === 'self'
        ? computeReflectionInsight({
            transactions,
            monthKey,
            currentUid,
            avgMonthlySpend: runway.avgMonthlySpend,
          })
        : null,
    [scope, transactions, monthKey, currentUid, runway.avgMonthlySpend],
  )

  const showPaydayBanner = Boolean(user && shouldSuggestPaydayRitual(user) && scope !== 'partner')

  const allCategories = useMemo(
    () => [...ALL_DEFAULT_CATEGORIES, ...customCategories],
    [customCategories],
  )
  const categoryMap = useMemo(
    () => Object.fromEntries(allCategories.map((c) => [c.id, c])),
    [allCategories],
  )

  const visiblePockets = useMemo(
    () => filterPocketsByScope(pockets, scope, currentUid),
    [pockets, scope, currentUid],
  )

  const pocketMetrics = useMemo(
    () => visiblePockets.map((p) => computePocketMetrics(p, transactions, monthKey, currentUid)),
    [visiblePockets, transactions, monthKey, currentUid],
  )

  const pocketMap = useMemo(
    () => Object.fromEntries(visiblePockets.map((p) => [p.id, p])),
    [visiblePockets],
  )

  const visiblePocketIds = useMemo(() => new Set(visiblePockets.map((p) => p.id)), [visiblePockets])

  const heroStats = useMemo(() => {
    let balance = 0
    let spend = 0
    let sharedSpendByMe = 0

    for (const pm of pocketMetrics) {
      if (scope === 'self') {
        if (pm.pocket.visibility !== 'shared') {
          balance += pm.balance
          spend += pm.monthExpense
        } else {
          sharedSpendByMe += pm.myMonthExpense
        }
      } else {
        balance += pm.balance
        spend += pm.monthExpense
      }
    }
    return { balance, spend, sharedSpendByMe }
  }, [pocketMetrics, scope])

  const monthVisibleTx = useMemo(
    () =>
      transactions.filter(
        (tx) => tx.monthKey === monthKey && visiblePocketIds.has(tx.pocketId),
      ),
    [transactions, monthKey, visiblePocketIds],
  )

  const activeCategoriesInMonth = useMemo(() => {
    const ids = new Set(monthVisibleTx.map((tx) => tx.categoryId))
    return allCategories.filter((c) => ids.has(c.id))
  }, [monthVisibleTx, allCategories])

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase()
    return monthVisibleTx.filter((tx) => {
      if (selectedPocketId && tx.pocketId !== selectedPocketId) return false
      if (typeFilter === 'expense' && tx.type !== 'expense') return false
      if (typeFilter === 'income' && tx.type !== 'income' && tx.type !== 'refund') return false
      if (typeFilter === 'transfer' && tx.type !== 'transfer') return false
      if (catFilter !== 'all' && tx.categoryId !== catFilter) return false
      if (q) {
        const cat = categoryMap[tx.categoryId]
        const catLabel = cat ? getCategoryLabel(cat, locale).toLowerCase() : ''
        const noteMatch = tx.note.toLowerCase().includes(q)
        if (!noteMatch && !catLabel.includes(q)) return false
      }
      return true
    })
  }, [monthVisibleTx, selectedPocketId, typeFilter, catFilter, search, categoryMap, locale])

  const grouped = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const tx of filteredTx) {
      const list = map.get(tx.date) || []
      list.push(tx)
      map.set(tx.date, list)
    }

    const groups = Array.from(map.entries()).map(([date, items]) => {
      const sortedItems = [...items].sort((a, b) => {
        if (sortBy === 'biggest') return b.amount - a.amount
        if (sortBy === 'smallest') return a.amount - b.amount
        if (sortBy === 'oldest') return a.createdAt - b.createdAt
        return b.createdAt - a.createdAt
      })
      const total = items.reduce((s, item) => s + item.amount, 0)
      return { date, items: sortedItems, total }
    })

    return groups.sort((a, b) => {
      if (sortBy === 'oldest') return a.date.localeCompare(b.date)
      if (sortBy === 'biggest') return b.total - a.total
      if (sortBy === 'smallest') return a.total - b.total
      return b.date.localeCompare(a.date)
    })
  }, [filteredTx, sortBy])

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (catFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0)

  const hasActiveFilters =
    activeFilterCount > 0 || search.trim().length > 0 || selectedPocketId !== null

  function resetAllFilters() {
    setSearch('')
    setSelectedPocketId(null)
    setTypeFilter('all')
    setCatFilter('all')
    setSortBy('newest')
  }

  const balanceLabel =
    scope === 'combined'
      ? t.combinedBalance
      : scope === 'partner'
        ? t.partnerBalance
        : t.personalBalance

  return (
    <div className="space-y-3.5">
      {/* Compact 2-Metric Hero Card */}
      <section className="rounded-3xl bg-[var(--surface)] p-4 border border-[var(--border)] shadow-xs space-y-2.5">
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-mid)]">
              {t.monthlySpend}
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-black text-[var(--rose)] tabular-nums break-words">
              {formatIdr(heroStats.spend, hideAmounts)}
            </p>
            {scope === 'self' && heroStats.sharedSpendByMe > 0 && (
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink-mid)]">
                +{formatCompactIdr(heroStats.sharedSpendByMe, hideAmounts)}{' '}
                {locale === 'en' ? 'in Shared' : 'di Bersama'}
              </p>
            )}
          </div>

          <div className="min-w-0 border-l border-[var(--border-soft)] pl-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-mid)]">
              {balanceLabel}
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-black text-[var(--sage)] tabular-nums break-words">
              {formatIdr(heroStats.balance, hideAmounts)}
            </p>
          </div>
        </div>

        {scope === 'combined' && (
          <p className="rounded-xl bg-[var(--muted)] px-3 py-1.5 text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t.combinedHint}
          </p>
        )}

        {/* Calm 1-Line Freedom Runway & Reflection Toggle (Progressive Disclosure) */}
        <button
          type="button"
          onClick={() => setShowInsightsDrawer((v) => !v)}
          aria-expanded={showInsightsDrawer}
          className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-left text-xs transition hover:border-[var(--primary-border)]"
        >
          <span className="flex min-w-0 items-center gap-2 font-bold text-[var(--foreground)]">
            <Shield className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <span className="truncate">
              {runway.runwayMonths !== null
                ? locale === 'en'
                  ? `Freedom Runway: ${runway.runwayMonths.toFixed(1)} mo safe`
                  : `Dana Darurat: ${runway.runwayMonths.toFixed(1).replace('.', ',')} bln aman`
                : locale === 'en'
                  ? 'Freedom Runway · Tap to view'
                  : 'Freedom Runway · Ketuk lihat'}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--primary)]">
            <span>{showInsightsDrawer ? (locale === 'en' ? 'Hide' : 'Tutup') : (locale === 'en' ? 'Details' : 'Detail')}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showInsightsDrawer ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      </section>

      {/* F3: Payday Window Banner (shown ONLY during 25th–1st payday window when not yet done) */}
      {showPaydayBanner && (
        <section
          aria-label={t.ritualTitle}
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--primary-border)] bg-[var(--primary-soft)] px-3.5 py-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--primary-border)] bg-[var(--surface)] text-[var(--primary)]">
              <Banknote className="h-4 w-4" strokeWidth={1.85} />
            </div>
            <p className="text-xs font-bold leading-snug text-[var(--foreground)]">
              {t.ritualBannerTitle}
            </p>
          </div>
          {onOpenRitualGajian && (
            <button
              type="button"
              onClick={onOpenRitualGajian}
              className="min-h-[44px] shrink-0 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-3.5 text-xs font-extrabold text-[var(--primary-foreground)] transition"
            >
              {t.ritualBannerCta}
            </button>
          )}
        </section>
      )}

      {/* Expandable Freedom Runway + Private Reflection Detail */}
      {showInsightsDrawer && (
        <div className="space-y-3">
          <FreedomRunwayCard runway={runway} hideAmounts={hideAmounts} locale={locale} />
          {scope === 'self' && reflectionInsight && reflectionInsight.taggedCount > 0 && (
            <ReflectionInsightCard
              insight={reflectionInsight}
              hideAmounts={hideAmounts}
              locale={locale}
            />
          )}
        </div>
      )}

      {/* Horizontal Pocket Quick-Filter Pills */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
        <button
          type="button"
          onClick={() => setSelectedPocketId(null)}
          className={`min-h-[44px] shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
            selectedPocketId === null
              ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--primary-foreground)]'
              : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
          }`}
        >
          {locale === 'en' ? 'All Pockets' : 'Semua Pocket'}
        </button>

        {pocketMetrics.map(({ pocket, balance }) => {
          const active = selectedPocketId === pocket.id
          return (
            <button
              key={pocket.id}
              type="button"
              onClick={() => setSelectedPocketId(active ? null : pocket.id)}
              className="flex min-h-[44px] max-w-[220px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition"
              style={{
                borderColor: active ? pocket.color : 'var(--border-soft)',
                backgroundColor: active ? `${pocket.color}20` : 'var(--surface)',
                color: 'var(--ink)',
              }}
            >
              <EntityIcon value={pocket.icon} color={pocket.color} size="xs" variant="plain" />
              <span className="truncate">{pocket.name}</span>
              <span className="shrink-0 text-[11px] font-extrabold text-[var(--ink-mid)] tabular-nums">
                {formatCompactIdr(balance, hideAmounts)}
              </span>
            </button>
          )
        })}
      </div>

      {/* Search + Filter Button */}
      <div className="flex items-center gap-2">
        <div className="flex min-h-[44px] flex-1 items-center gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-1">
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-mid)]" strokeWidth={1.75} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={locale === 'en' ? 'Search transactions...' : 'Cari transaksi...'}
            className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--ink)] outline-none placeholder:text-[var(--ink-mid)]/70"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={locale === 'en' ? 'Clear search' : 'Hapus pencarian'}
              className="flex h-11 w-11 -mr-2 shrink-0 items-center justify-center rounded-xl text-[var(--ink-mid)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowFilter(true)}
          className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-xs font-extrabold transition ${
            activeFilterCount > 0
              ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--primary-foreground)]'
              : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </div>

      {/* Grouped Transaction Feed */}
      {grouped.length === 0 ? (
        hasActiveFilters ? (
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <Search className="h-5 w-5" strokeWidth={1.85} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[var(--ink)]">
                {locale === 'en' ? 'No matching transactions' : 'Tidak ada transaksi yang cocok'}
              </p>
              <p className="text-xs font-medium text-[var(--ink-mid)]">
                {locale === 'en'
                  ? 'Try clearing your search or pocket filters for this month.'
                  : 'Coba reset pencarian atau filter pocket untuk bulan ini.'}
              </p>
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--ink)] px-5 text-xs font-extrabold text-[var(--primary-foreground)] active:scale-95 transition"
            >
              {locale === 'en' ? 'Reset Filter' : 'Reset Filter'}
            </button>
          </div>
        ) : scope === 'partner' ? (
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--info-soft)] text-[var(--info-ink)]">
              <Users className="h-5 w-5" strokeWidth={1.85} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[var(--ink)]">
                {locale === 'en'
                  ? 'No partner transactions this month'
                  : 'Belum ada transaksi pasangan bulan ini'}
              </p>
              <p className="text-xs font-medium text-[var(--ink-mid)]">
                {locale === 'en'
                  ? "Only Shared and Partner-View pockets appear here — Private entries stay hidden."
                  : 'Hanya pocket Bersama & Pasangan Lihat yang tampil di sini — catatan Pribadi tetap rahasia.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center space-y-3 shadow-[var(--shadow-card)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <ReceiptText className="h-6 w-6" strokeWidth={1.85} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[var(--ink)]">{t.noTransactions}</p>
              <p className="text-xs font-medium text-[var(--ink-mid)]">{t.tapPlusHint}</p>
            </div>
            {onQuickLogClick && (
              <button
                type="button"
                onClick={onQuickLogClick}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-5 text-xs font-extrabold text-[var(--primary-foreground)] shadow-xs active:scale-95 transition"
              >
                {locale === 'en' ? '+ Log Now' : '+ Catat Sekarang'}
              </button>
            )}
          </div>
        )
      ) : (
        <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] px-4 py-3 divide-y divide-[var(--border-soft)]">
          {grouped.map(({ date, items }) => {
            const daySpend = items
              .filter((tx) => tx.type === 'expense')
              .reduce((s, tx) => s + tx.amount, 0)
            return (
              <div key={date} className="py-2.5 first:pt-1 last:pb-1">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-extrabold text-[var(--ink-mid)]">
                  <span>{formatDateGroupLabel(date, locale)}</span>
                  <span className="tabular-nums">{formatIdr(daySpend, hideAmounts)}</span>
                </div>

                <div className="space-y-2">
                  {items.map((tx) => {
                    const pocket = pocketMap[tx.pocketId]
                    const cat = categoryMap[tx.categoryId]
                    const isIncome = tx.type === 'income' || tx.type === 'refund'
                    const isTransfer = tx.type === 'transfer'
                    const canEdit = tx.writableUids.includes(currentUid)

                    return (
                      <div
                        key={tx.id}
                        onClick={() => canEdit && onEditTransaction(tx)}
                        className={`flex min-h-[44px] items-center gap-3 rounded-xl px-1.5 py-2 transition ${
                          canEdit ? 'cursor-pointer hover:bg-[var(--rose-pale)]/55' : ''
                        }`}
                      >
                        {isTransfer ? (
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                            style={{ backgroundColor: 'var(--info-soft)' }}
                          >
                            <ArrowLeftRight className="h-4 w-4 text-[var(--info)]" />
                          </div>
                        ) : (
                          <EntityIcon
                            value={cat?.emoji}
                            color={cat?.color || '#334155'}
                            size="md"
                            variant="soft"
                          />
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[var(--ink)]">
                            {tx.note ||
                              (isTransfer
                                ? tx.counterpartyLabel || 'Transfer'
                                : cat
                                  ? getCategoryLabel(cat, locale)
                                  : 'Transaksi')}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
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
                            {tx.type === 'refund' && (
                              <span className="rounded-full bg-[var(--sage-light)] px-2 py-0.5 text-[var(--success-ink)]">
                                Refund
                              </span>
                            )}
                            {scope === 'self' &&
                              tx.type === 'expense' &&
                              tx.reflectionTag &&
                              tx.createdByUid === currentUid && (
                                <span
                                  className={`rounded-full px-2 py-0.5 ${
                                    tx.reflectionTag === 'puas'
                                      ? 'bg-[var(--success-soft)] text-[var(--success-ink)]'
                                      : tx.reflectionTag === 'impulsif'
                                        ? 'bg-[var(--warning-soft)] text-[var(--warning-ink)]'
                                        : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                                  }`}
                                >
                                  {tx.reflectionTag === 'puas'
                                    ? t.reflectionPuas
                                    : tx.reflectionTag === 'impulsif'
                                      ? t.reflectionImpulsif
                                      : t.reflectionBiasa}
                                </span>
                              )}
                            {tx.counterpartyLabel && isTransfer && (
                              <span className="rounded-full bg-[var(--lavender-light)] px-2 py-0.5 text-[var(--lavender)]">
                                {tx.transferDirection === 'in' ? '← ' : '→ '}
                                {tx.counterpartyLabel}
                              </span>
                            )}
                            {pocket?.visibility === 'shared' && (
                              <span className="text-[var(--ink-mid)]">· {tx.createdByName}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-xs font-black tabular-nums ${
                              isTransfer
                                ? 'text-[var(--lavender)]'
                                : isIncome
                                  ? 'text-[var(--sage)]'
                                  : 'text-[var(--ink)]'
                            }`}
                          >
                            {isTransfer
                              ? tx.transferDirection === 'in'
                                ? `+${formatIdr(tx.amount, hideAmounts)}`
                                : `-${formatIdr(tx.amount, hideAmounts)}`
                              : isIncome
                                ? `+${formatIdr(tx.amount, hideAmounts)}`
                                : formatIdr(tx.amount, hideAmounts)}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onDeleteTransaction(tx)
                              }}
                              aria-label="Delete"
                              className="flex h-11 w-11 -mr-1.5 items-center justify-center rounded-xl text-[var(--ink-mid)] hover:bg-[var(--rose-pale)] hover:text-[var(--rose)] transition"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Filter & Sort Sheet */}
      {showFilter && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={locale === 'en' ? 'Filter & Sort' : 'Filter & Urutkan'}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
          onClick={() => setShowFilter(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] p-5 pb-safe sm:pb-5 space-y-4 border border-[var(--border)] max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[var(--ink)]">
                {locale === 'en' ? 'Filter & Sort' : 'Filter & Urutkan'}
              </h3>
              <div className="flex items-center gap-2">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('all')
                      setCatFilter('all')
                      setSortBy('newest')
                    }}
                    className="min-h-[44px] rounded-full bg-[var(--rose-light)] px-3.5 text-xs font-extrabold text-[var(--rose)]"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFilter(false)}
                  aria-label={locale === 'en' ? 'Close filter' : 'Tutup filter'}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-mid)]">
                {locale === 'en' ? 'Type' : 'Tipe Transaksi'}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'all', label: locale === 'en' ? 'All' : 'Semua' },
                    { id: 'expense', label: t.expense },
                    { id: 'income', label: t.income },
                    { id: 'transfer', label: t.transfer },
                  ] as { id: TypeFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTypeFilter(opt.id)}
                    className={`min-h-[44px] rounded-xl border px-2 text-xs font-extrabold transition ${
                      typeFilter === opt.id
                        ? 'border-[var(--rose)] bg-[var(--rose-light)] text-[var(--rose)]'
                        : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-mid)]">
                {locale === 'en' ? 'Sort By' : 'Urutkan'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'newest', label: locale === 'en' ? 'Newest' : 'Terbaru' },
                    { id: 'oldest', label: locale === 'en' ? 'Oldest' : 'Terlama' },
                    { id: 'biggest', label: locale === 'en' ? 'Largest Amount' : 'Nominal Terbesar' },
                    { id: 'smallest', label: locale === 'en' ? 'Smallest Amount' : 'Nominal Terkecil' },
                  ] as { id: SortOption; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortBy(opt.id)}
                    className={`min-h-[44px] rounded-xl border px-3 text-left text-xs font-extrabold transition ${
                      sortBy === opt.id
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--primary-foreground)]'
                        : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {activeCategoriesInMonth.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-mid)]">
                  {locale === 'en' ? 'Category' : 'Kategori'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCatFilter('all')}
                    className={`min-h-[44px] rounded-full border px-3.5 text-xs font-bold ${
                      catFilter === 'all'
                        ? 'border-[var(--lavender)] bg-[var(--lavender-light)] text-[var(--ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
                    }`}
                  >
                    {locale === 'en' ? 'All' : 'Semua'}
                  </button>
                  {activeCategoriesInMonth.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCatFilter(catFilter === cat.id ? 'all' : cat.id)}
                      className={`min-h-[44px] rounded-full border px-3.5 text-xs font-bold ${
                        catFilter === cat.id
                          ? 'border-[var(--rose)] bg-[var(--rose-light)] text-[var(--ink)]'
                          : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
                      }`}
                    >
                      {cat.emoji} {getCategoryLabel(cat, locale)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowFilter(false)}
              className="min-h-[48px] w-full rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-sm font-extrabold text-[var(--primary-foreground)]"
            >
              {locale === 'en' ? 'Apply' : 'Terapkan'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
