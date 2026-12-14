import { useState } from 'react'
import { CalendarClock, ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { formatCompactIdr } from '../lib/currency'
import {
  computeDefaultTargetDate,
  computeSinkingMonthlySetAside,
  SINKING_FUND_TEMPLATES,
  type SinkingFundTemplate,
} from '../lib/financialCraft'
import { COPY } from '../lib/i18n'
import type { Locale } from '../types/models'

interface SinkingFundTemplatesProps {
  locale: Locale
  hideAmounts: boolean
  onSelectTemplate: (template: SinkingFundTemplate) => void
}

export default function SinkingFundTemplates({
  locale,
  hideAmounts,
  onSelectTemplate,
}: SinkingFundTemplatesProps) {
  const t = COPY[locale]
  const [expanded, setExpanded] = useState(true)

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[var(--shadow-card)] space-y-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl text-left"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
            <CalendarClock className="h-4 w-4" strokeWidth={1.9} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-extrabold text-[var(--foreground)]">
              {t.sinkingTitle}
            </h3>
            <p className="truncate text-[11px] font-medium text-[var(--muted-foreground)]">
              {t.sinkingSubtitle}
            </p>
          </div>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--muted)] text-[var(--muted-foreground)]">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {expanded && (
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
          {SINKING_FUND_TEMPLATES.map((tpl) => {
            const defaultTargetDate = computeDefaultTargetDate(tpl.defaultMonthsAhead)
            const setAside = computeSinkingMonthlySetAside({
              targetAmount: tpl.defaultTargetIdr,
              currentBalance: 0,
              targetDate: defaultTargetDate,
            })
            const templateName = locale === 'en' ? tpl.nameEn : tpl.nameId
            const templateSubtitle = locale === 'en' ? tpl.subtitleEn : tpl.subtitleId
            const monthlyAmt = setAside.monthlySetAside ?? 0

            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onSelectTemplate(tpl)}
                className="flex min-h-[44px] w-[212px] shrink-0 flex-col justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--cream)] p-3 text-left transition hover:border-[var(--primary-border)] hover:bg-[var(--primary-soft)]/35 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base"
                    style={{ backgroundColor: `${tpl.color}1C` }}
                  >
                    {tpl.icon}
                  </span>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
                  </span>
                </div>

                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-xs font-extrabold text-[var(--foreground)]">
                    {templateName}
                  </p>
                  <p className="truncate text-[11px] font-medium text-[var(--muted-foreground)]">
                    {templateSubtitle}
                  </p>
                </div>

                <div className="space-y-0.5 border-t border-[var(--border)] pt-1.5">
                  <p className="text-[10px] font-bold text-[var(--subtle-foreground)] tabular-nums">
                    Target Rp {formatCompactIdr(tpl.defaultTargetIdr, hideAmounts)} ·{' '}
                    {tpl.defaultMonthsAhead} {locale === 'en' ? 'mos' : 'bln'}
                  </p>
                  <p className="text-[11px] font-extrabold text-[var(--primary)] tabular-nums">
                    {t.sinkingSetAsidePrefix} Rp {formatCompactIdr(monthlyAmt, hideAmounts)}
                    {locale === 'en' ? '/mo' : '/bln'}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
