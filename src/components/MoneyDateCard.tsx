import {
  ArrowRight,
  HeartHandshake,
  Lock,
  Minus,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { formatCompactIdr, formatIdr } from '../lib/currency'
import type { MoneyDateRecapResult } from '../lib/financialCraft'
import { COPY, getCategoryLabel } from '../lib/i18n'
import type { Category, Locale } from '../types/models'

interface MoneyDateCardProps {
  recap: MoneyDateRecapResult
  allCategories: Category[]
  hideAmounts: boolean
  locale: Locale
  onCreatePrivateJajan?: () => void
  onGoToPockets?: () => void
}

export default function MoneyDateCard({
  recap,
  allCategories,
  hideAmounts,
  locale,
  onCreatePrivateJajan,
  onGoToPockets,
}: MoneyDateCardProps) {
  const isEn = locale === 'en'
  const t = COPY[locale]

  const shiftCat =
    recap.bigShift.kind === 'category' && recap.bigShift.categoryId
      ? allCategories.find((c) => c.id === recap.bigShift.categoryId)
      : undefined

  const shiftLabel = shiftCat
    ? getCategoryLabel(shiftCat, locale)
    : (recap.bigShift.categoryId ?? '')

  const primaryPrivatePocket = recap.myPrivateJajanPockets[0] ?? null

  return (
    <section
      aria-label={t.moneyDateTitle}
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] space-y-3.5"
    >
      {/* Header */}
      <div className="flex items-start gap-2.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
          <HeartHandshake className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-[var(--foreground)]">{t.moneyDateTitle}</h3>
          <p className="text-xs font-medium text-[var(--muted-foreground)]">{t.moneyDateSubtitle}</p>
        </div>
      </div>

      {/* 3-Point Calm Couple Recap Grid */}
      <div className="space-y-2.5">
        {/* 1. Combined Savings Rate */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--cream)] p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--muted-foreground)]">
              {t.moneyDateCombinedRate}
            </p>
            <p className="text-xs font-semibold text-[var(--subtle-foreground)] tabular-nums">
              {isEn ? 'In' : 'Masuk'} {formatCompactIdr(recap.combinedIncome, hideAmounts)} ·{' '}
              {isEn ? 'Out' : 'Keluar'} {formatCompactIdr(recap.combinedSpend, hideAmounts)}
            </p>
          </div>
          <div className="text-right shrink-0">
            <span
              className={`text-xl font-black tabular-nums ${
                recap.combinedSavingsRate.savingsRatePct !== null &&
                recap.combinedSavingsRate.savingsRatePct >= 10
                  ? 'text-[var(--success)]'
                  : recap.combinedSavingsRate.savingsRatePct !== null &&
                      recap.combinedSavingsRate.savingsRatePct < 0
                    ? 'text-[var(--destructive)]'
                    : 'text-[var(--foreground)]'
              }`}
            >
              {recap.combinedSavingsRate.savingsRatePct !== null
                ? `${recap.combinedSavingsRate.savingsRatePct}%`
                : '—'}
            </span>
          </div>
        </div>

        {/* 2. Nearest Shared Goal Progress */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--cream)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Target className="h-3.5 w-3.5 text-[var(--primary)] shrink-0" />
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--muted-foreground)] truncate">
                {t.moneyDateNearestGoal}
              </span>
            </div>
            {recap.nearestSharedGoal && (
              <span className="text-xs font-black text-[var(--primary)] tabular-nums shrink-0">
                {recap.nearestSharedGoal.progressPct}%
              </span>
            )}
          </div>

          {recap.nearestSharedGoal ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[var(--foreground)]">
                <span className="truncate">
                  {recap.nearestSharedGoal.icon} {recap.nearestSharedGoal.name}
                </span>
                <span className="shrink-0 tabular-nums text-[var(--muted-foreground)]">
                  {formatCompactIdr(recap.nearestSharedGoal.balance, hideAmounts)} /{' '}
                  {formatCompactIdr(recap.nearestSharedGoal.targetAmount, hideAmounts)}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--muted)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(0, recap.nearestSharedGoal.progressPct))}%`,
                    backgroundColor: recap.nearestSharedGoal.color || 'var(--primary)',
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[var(--muted-foreground)]">
                {t.moneyDateNoSharedGoal}
              </p>
              {onGoToPockets && (
                <button
                  type="button"
                  onClick={onGoToPockets}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-extrabold text-[var(--primary)] hover:bg-[var(--primary-soft)] transition"
                >
                  <span>{isEn ? 'Pockets' : 'Pocket'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3. 1 Big Shift This Month */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--cream)] p-3.5 space-y-1.5">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--muted-foreground)]">
            {t.moneyDateBigShift}
          </p>

          {recap.bigShift.kind === 'category' ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {shiftCat?.emoji && <span className="text-base shrink-0">{shiftCat.emoji}</span>}
                <span className="truncate text-xs font-extrabold text-[var(--foreground)]">
                  {shiftLabel}
                </span>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold tabular-nums ${
                  recap.bigShift.direction === 'down'
                    ? 'bg-[var(--success-soft)] text-[var(--success-ink)]'
                    : 'bg-[var(--warning-soft)] text-[var(--warning-ink)]'
                }`}
              >
                {recap.bigShift.direction === 'down' ? (
                  <TrendingDown className="h-3.5 w-3.5" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5" />
                )}
                <span>
                  {recap.bigShift.deltaAmount > 0 ? '+' : '-'}
                  {formatCompactIdr(Math.abs(recap.bigShift.deltaAmount), hideAmounts)}
                  {recap.bigShift.pctChange !== null
                    ? ` (${recap.bigShift.pctChange > 0 ? '+' : ''}${recap.bigShift.pctChange}%)`
                    : ''}
                </span>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted-foreground)]">
              <Minus className="h-3.5 w-3.5 text-[var(--subtle-foreground)] shrink-0" />
              <span>{t.moneyDateNoShift}</span>
            </div>
          )}
        </div>
      </div>

      {/* Guilt-Free Private Jajan Pocket Section */}
      <div className="rounded-2xl border border-[var(--primary-border)] bg-[var(--primary-soft)]/60 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-[var(--primary)] shrink-0" />
              <h4 className="text-xs font-extrabold text-[var(--foreground)]">
                {t.moneyDatePrivateJajanTitle}
              </h4>
            </div>
            <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {t.moneyDatePrivateJajanHint}
            </p>
          </div>
        </div>

        {primaryPrivatePocket ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm"
                style={{
                  backgroundColor: `${primaryPrivatePocket.pocket.color}20`,
                }}
              >
                {primaryPrivatePocket.pocket.icon}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-[var(--foreground)]">
                  {primaryPrivatePocket.pocket.name}
                  {recap.myPrivateJajanPockets.length > 1 && (
                    <span className="ml-1 text-[10px] font-bold text-[var(--subtle-foreground)]">
                      (+{recap.myPrivateJajanPockets.length - 1})
                    </span>
                  )}
                </p>
                <p className="text-[11px] font-semibold text-[var(--muted-foreground)] tabular-nums">
                  {isEn ? 'Spent this mo' : 'Terpakai bln ini'}:{' '}
                  {formatIdr(primaryPrivatePocket.monthExpense, hideAmounts)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-black text-[var(--primary)] tabular-nums">
                {formatIdr(primaryPrivatePocket.balance, hideAmounts)}
              </span>
              {onGoToPockets && (
                <button
                  type="button"
                  onClick={onGoToPockets}
                  aria-label={isEn ? 'Open private pocket' : 'Buka pocket pribadi'}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--cream)] text-[var(--foreground)] hover:bg-[var(--muted)] transition"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onCreatePrivateJajan?.()}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 text-xs font-extrabold text-[var(--primary-foreground)] shadow-2xs active:scale-99 transition"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{t.moneyDateCreatePrivateJajan}</span>
          </button>
        )}
      </div>
    </section>
  )
}
