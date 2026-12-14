import { Check, Compass, Sparkles } from 'lucide-react'
import { formatCompactIdr, formatIdr } from '../lib/currency'
import { RUNWAY_MILESTONES, type FreedomRunwayResult } from '../lib/financialCraft'
import { COPY } from '../lib/i18n'
import type { Locale } from '../types/models'

export interface FreedomRunwayCardProps {
  runway: FreedomRunwayResult
  hideAmounts: boolean
  locale: Locale
}

export default function FreedomRunwayCard({
  runway,
  hideAmounts,
  locale,
}: FreedomRunwayCardProps) {
  const t = COPY[locale]
  const isEn = locale === 'en'

  const runwayDisplay =
    runway.runwayMonths !== null
      ? `${runway.runwayMonths.toFixed(1)} ${t.runwayMonthsUnit}`
      : `— ${t.runwayMonthsUnit}`

  const reachedAll = runway.runwayMonths !== null && runway.nextMilestone === null

  return (
    <section
      aria-label={t.runwayTitle}
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-soft)] border border-[var(--primary-border)] text-[var(--primary)]">
            <Compass className="h-5 w-5" strokeWidth={1.85} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-[var(--foreground)] tracking-tight">
              {t.runwayTitle}
            </h2>
            <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {t.runwaySubtitle}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-xl font-black tracking-tight text-[var(--primary)] tabular-nums">
            {runwayDisplay}
          </p>
          {runway.isPartialHistory && (
            <p className="text-[10px] font-semibold text-[var(--subtle-foreground)]">
              {isEn
                ? `Based on last ${runway.historyMonthsUsed} mos`
                : `Berdasarkan ${runway.historyMonthsUsed} bln terakhir`}
            </p>
          )}
        </div>
      </div>

      {/* 4-Step Calm Milestone Strip */}
      <div className="grid grid-cols-4 gap-1.5">
        {RUNWAY_MILESTONES.map((milestone) => {
          const isReached = runway.runwayMonths !== null && runway.runwayMonths >= milestone
          const isNextTarget = runway.nextMilestone === milestone
          return (
            <div
              key={milestone}
              className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-extrabold tabular-nums transition ${
                isReached
                  ? 'border-[var(--primary-border)] bg-[var(--success-soft)] text-[var(--success-ink)]'
                  : isNextTarget
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--cream)] text-[var(--subtle-foreground)]'
              }`}
            >
              {isReached && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />}
              <span>
                {milestone} {t.runwayMonthsUnit}
              </span>
            </div>
          )
        })}
      </div>

      {/* Liquid Savings vs 3-Month Avg Spend */}
      <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--cream)] px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--muted-foreground)] truncate">
            {t.runwayLiquidLabel}
          </p>
          <p className="mt-0.5 text-xs sm:text-sm font-extrabold text-[var(--foreground)] tabular-nums truncate">
            {formatIdr(runway.liquidSavingsTotal, hideAmounts)}
          </p>
        </div>
        <div className="min-w-0 border-l border-[var(--border)] pl-2.5">
          <p className="text-[11px] font-semibold text-[var(--muted-foreground)] truncate">
            {t.runwayAvgSpendLabel}
          </p>
          <p className="mt-0.5 text-xs sm:text-sm font-extrabold text-[var(--foreground)] tabular-nums truncate">
            {formatIdr(runway.avgMonthlySpend, hideAmounts)}
          </p>
        </div>
      </div>

      {/* Calm Next-Milestone Hint */}
      {runway.runwayMonths === null ? (
        <p className="text-xs font-medium text-[var(--muted-foreground)]">{t.runwayNoSpendHint}</p>
      ) : reachedAll ? (
        <div className="flex items-center gap-1.5 rounded-xl bg-[var(--success-soft)] px-3 py-2 text-xs font-bold text-[var(--success-ink)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span>{t.runwayReachedAll}</span>
        </div>
      ) : (
        runway.nextMilestone !== null && (
          <p className="text-xs font-semibold text-[var(--muted-foreground)] tabular-nums">
            {t.runwayNextGoalPrefix}{' '}
            <span className="font-extrabold text-[var(--primary)]">
              {runway.nextMilestone} {t.runwayMonthsUnit}
            </span>
            : +{formatCompactIdr(runway.amountToNextMilestone, hideAmounts)}
          </p>
        )
      )}
    </section>
  )
}
