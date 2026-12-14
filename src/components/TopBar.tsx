import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react'
import { formatMonthLabel } from '../lib/date'
import { COPY } from '../lib/i18n'
import type { CoupleScope, Locale } from '../types/models'

interface TopBarProps {
  viewYear: number
  viewMonth: number
  onPrevMonth: () => void
  onNextMonth: () => void
  canGoNext: boolean
  hasCouple: boolean
  partnerName: string | null
  scope: CoupleScope
  onChangeScope: (scope: CoupleScope) => void
  hideAmounts: boolean
  onToggleHide: () => void
  locale: Locale
}

export default function TopBar({
  viewYear,
  viewMonth,
  onPrevMonth,
  onNextMonth,
  canGoNext,
  hasCouple,
  partnerName,
  scope,
  onChangeScope,
  hideAmounts,
  onToggleHide,
  locale,
}: TopBarProps) {
  const t = COPY[locale]

  const scopes: { id: CoupleScope; label: string }[] = [
    { id: 'self', label: t.scopeSelf },
    { id: 'partner', label: partnerName || t.scopePartner },
    { id: 'combined', label: t.scopeCombined },
  ]

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
      <div className="mx-auto max-w-lg px-4 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          {/* Month switcher */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <button
              type="button"
              onClick={onPrevMonth}
              aria-label="Previous month"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--muted)] text-[var(--foreground)] hover:bg-[var(--border)] active:scale-95 transition"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={2.25} />
            </button>
            <span className="min-w-0 flex-1 truncate px-1 text-center text-sm font-bold text-[var(--foreground)]">
              {formatMonthLabel(viewYear, viewMonth, locale)}
            </span>
            <button
              type="button"
              onClick={onNextMonth}
              disabled={!canGoNext}
              aria-label="Next month"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--muted)] text-[var(--foreground)] hover:bg-[var(--border)] disabled:opacity-35 active:scale-95 transition"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2.25} />
            </button>
          </div>

          {/* Privacy mask toggle */}
          <button
            type="button"
            onClick={onToggleHide}
            aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted-foreground)] hover:border-[var(--border-strong)] active:scale-95 transition"
          >
            {hideAmounts ? (
              <EyeOff className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.75} />
            ) : (
              <Eye className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.75} />
            )}
            <span>{hideAmounts ? 'Hidden' : 'Rp'}</span>
          </button>
        </div>

        {/* Progressive Couple Scope Switcher — hidden in Solo mode */}
        {hasCouple && (
          <div className="flex rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
            {scopes.map((s) => {
              const active = scope === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChangeScope(s.id)}
                  className={`min-w-0 min-h-[44px] flex-1 truncate rounded-lg px-2 text-xs font-bold transition ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {s.label}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </header>
  )
}
