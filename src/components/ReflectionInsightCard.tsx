import { Lock, Sparkles } from 'lucide-react'
import { formatCompactIdr } from '../lib/currency'
import type { ReflectionInsightResult } from '../lib/financialCraft'
import { COPY } from '../lib/i18n'
import type { Locale } from '../types/models'

export interface ReflectionInsightCardProps {
  insight: ReflectionInsightResult
  hideAmounts: boolean
  locale: Locale
}

export default function ReflectionInsightCard({
  insight,
  hideAmounts,
  locale,
}: ReflectionInsightCardProps) {
  const t = COPY[locale]
  const isEn = locale === 'en'

  if (insight.taggedCount === 0) return null

  return (
    <section
      aria-label={t.reflectionCardTitle}
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-[var(--foreground)] tracking-tight">
          {t.reflectionCardTitle}
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-[10px] font-bold text-[var(--muted-foreground)]">
          <Lock className="h-3 w-3 shrink-0" strokeWidth={2} />
          <span>{t.reflectionPrivateBadge}</span>
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--success-soft)] px-2.5 py-2">
          <p className="text-[11px] font-bold text-[var(--success-ink)]">{t.reflectionPuas}</p>
          <p className="mt-0.5 text-base font-black text-[var(--success-ink)] tabular-nums">
            {insight.puasCount}
            <span className="ml-1 text-[10px] font-semibold">
              {isEn ? 'tx' : 'trx'}
            </span>
          </p>
          <p className="text-[10px] font-semibold text-[var(--success-ink)] tabular-nums truncate">
            {formatCompactIdr(insight.puasAmount, hideAmounts)}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--muted)] px-2.5 py-2">
          <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
            {t.reflectionBiasa}
          </p>
          <p className="mt-0.5 text-base font-black text-[var(--foreground)] tabular-nums">
            {insight.biasaCount}
            <span className="ml-1 text-[10px] font-semibold text-[var(--muted-foreground)]">
              {isEn ? 'tx' : 'trx'}
            </span>
          </p>
          <p className="text-[10px] font-semibold text-[var(--muted-foreground)] tabular-nums truncate">
            {formatCompactIdr(insight.biasaAmount, hideAmounts)}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--warning-soft)] px-2.5 py-2">
          <p className="text-[11px] font-bold text-[var(--warning-ink)]">
            {t.reflectionImpulsif}
          </p>
          <p className="mt-0.5 text-base font-black text-[var(--warning-ink)] tabular-nums">
            {insight.impulsifCount}
            <span className="ml-1 text-[10px] font-semibold">
              {isEn ? 'tx' : 'trx'}
            </span>
          </p>
          <p className="text-[10px] font-semibold text-[var(--warning-ink)] tabular-nums truncate">
            {formatCompactIdr(insight.impulsifAmount, hideAmounts)}
          </p>
        </div>
      </div>

      {insight.impulsifAmount > 0 ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--cream)] px-3 py-2 text-xs font-semibold text-[var(--muted-foreground)] tabular-nums">
          {t.reflectionImpulsifDaysPrefix}{' '}
          <span className="font-extrabold text-[var(--warning-ink)]">
            ~{insight.impulsifRunwayDays} {t.reflectionImpulsifDaysSuffix}
          </span>{' '}
          ({formatCompactIdr(insight.impulsifAmount, hideAmounts)})
        </p>
      ) : (
        <div className="flex items-center gap-1.5 rounded-2xl bg-[var(--success-soft)] px-3 py-2 text-xs font-bold text-[var(--success-ink)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span>{t.reflectionZeroImpulsif}</span>
        </div>
      )}
    </section>
  )
}
