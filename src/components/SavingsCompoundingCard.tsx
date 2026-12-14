import { useState } from 'react'
import { PiggyBank, TrendingUp } from 'lucide-react'
import { formatCompactIdr, formatIdr } from '../lib/currency'
import {
  BENCHMARK_RATES,
  computeCompoundingPreview,
  type SavingsRateResult,
  type SavingsRateTier,
} from '../lib/financialCraft'
import { COPY } from '../lib/i18n'
import type { Locale } from '../types/models'

type BenchmarkKey = keyof typeof BENCHMARK_RATES

interface SavingsCompoundingCardProps {
  savingsRate: SavingsRateResult
  monthlyNetSavingsForCompounding: number
  isYearly: boolean
  hideAmounts: boolean
  locale: Locale
}

function getTierBadge(tier: SavingsRateTier, isEn: boolean): { label: string; className: string } {
  switch (tier) {
    case 'strong':
      return {
        label: isEn ? 'Strong (≥20%)' : 'Kuat (≥20%)',
        className: 'bg-[var(--success-soft)] text-[var(--success-ink)]',
      }
    case 'steady':
      return {
        label: isEn ? 'Steady (10–19%)' : 'Stabil (10–19%)',
        className: 'bg-[var(--primary-soft)] text-[var(--primary)]',
      }
    case 'building':
      return {
        label: isEn ? 'Building (<10%)' : 'Mulai Tumbuh (<10%)',
        className: 'bg-[var(--warning-soft)] text-[var(--warning-ink)]',
      }
    case 'negative':
      return {
        label: isEn ? 'Deficit' : 'Defisit',
        className: 'bg-[var(--destructive-soft)] text-[var(--destructive-ink)]',
      }
    case 'no_income':
    default:
      return {
        label: isEn ? 'No income logged' : 'Belum ada pemasukan',
        className: 'bg-[var(--muted)] text-[var(--muted-foreground)]',
      }
  }
}

export default function SavingsCompoundingCard({
  savingsRate,
  monthlyNetSavingsForCompounding,
  isYearly,
  hideAmounts,
  locale,
}: SavingsCompoundingCardProps) {
  const isEn = locale === 'en'
  const t = COPY[locale]
  const [benchmark, setBenchmark] = useState<BenchmarkKey>('SBN')

  const annualRate = BENCHMARK_RATES[benchmark]
  const compounding = computeCompoundingPreview(monthlyNetSavingsForCompounding, annualRate)
  const tierBadge = getTierBadge(savingsRate.tier, isEn)

  const horizonLabels: Record<1 | 3 | 5, string> = {
    1: t.compoundingYear1,
    3: t.compoundingYear3,
    5: t.compoundingYear5,
  }

  return (
    <section
      aria-label={t.compoundingTitle}
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] space-y-3.5"
    >
      {/* Top Row: Savings Rate Hero + Health Tier */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
            <PiggyBank className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
              {t.savingsRateLabel}
            </p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-black text-[var(--foreground)] tabular-nums">
                {savingsRate.savingsRatePct !== null ? `${savingsRate.savingsRatePct}%` : '—'}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${tierBadge.className}`}
              >
                {tierBadge.label}
              </span>
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-[11px] font-bold text-[var(--subtle-foreground)]">
            {isEn ? 'Net Savings' : 'Selisih Bersih'}
          </p>
          <p
            className={`mt-0.5 text-sm font-black tabular-nums ${
              savingsRate.netSavings >= 0 ? 'text-[var(--success)]' : 'text-[var(--destructive)]'
            }`}
          >
            {savingsRate.netSavings > 0 ? '+' : ''}
            {formatIdr(savingsRate.netSavings, hideAmounts)}
          </p>
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-[var(--border)] pt-3 space-y-3">
        {/* Compounding Header + Benchmark Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-[var(--primary)] shrink-0" />
              <h3 className="text-sm font-extrabold text-[var(--foreground)]">
                {t.compoundingTitle}
              </h3>
            </div>
            <p className="mt-0.5 text-xs font-medium text-[var(--muted-foreground)]">
              {isYearly
                ? isEn
                  ? 'Projected from average monthly net savings across active months'
                  : 'Proyeksi dari rata-rata tabungan bersih bulanan di bulan aktif'
                : t.compoundingSubtitle}
            </p>
          </div>

          <div
            role="group"
            aria-label={isEn ? 'Conservative return benchmark' : 'Patokan imbal hasil konservatif'}
            className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--muted)] p-1"
          >
            <button
              type="button"
              onClick={() => setBenchmark('RDPU')}
              aria-pressed={benchmark === 'RDPU'}
              className={`min-h-[44px] rounded-lg px-3 text-xs font-extrabold transition ${
                benchmark === 'RDPU'
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-2xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              5% RDPU
            </button>
            <button
              type="button"
              onClick={() => setBenchmark('SBN')}
              aria-pressed={benchmark === 'SBN'}
              className={`min-h-[44px] rounded-lg px-3 text-xs font-extrabold transition ${
                benchmark === 'SBN'
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-2xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              6% SBN
            </button>
          </div>
        </div>

        {/* Projections or Calm Zero Hint */}
        {compounding.hasPositiveSavings ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl bg-[var(--cream)] border border-[var(--border)] px-3 py-2 text-xs">
              <span className="font-bold text-[var(--muted-foreground)]">
                {isEn ? 'Monthly set-aside pace' : 'Ritme sisihkan / bulan'}
              </span>
              <span className="font-black text-[var(--foreground)] tabular-nums">
                {formatIdr(compounding.monthlyContribution, hideAmounts)}
                <span className="font-bold text-[var(--subtle-foreground)]">
                  {isEn ? '/mo' : '/bln'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {compounding.horizons.map((h) => (
                <div
                  key={h.years}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--cream)] p-3 space-y-1"
                >
                  <p className="text-[11px] font-extrabold text-[var(--muted-foreground)]">
                    {horizonLabels[h.years]}
                  </p>
                  <p className="text-sm font-black text-[var(--foreground)] tabular-nums break-words">
                    {formatCompactIdr(h.futureValue, hideAmounts)}
                  </p>
                  <p className="text-[10px] font-bold text-[var(--success-ink)] tabular-nums">
                    +{formatCompactIdr(h.estimatedYield, hideAmounts)}
                  </p>
                  <p className="text-[10px] font-medium text-[var(--subtle-foreground)] leading-tight">
                    {t.compoundingYieldLabel}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--cream)] px-4 py-3.5 text-center">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              {t.compoundingZeroHint}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
