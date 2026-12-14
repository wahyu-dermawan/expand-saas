import { AlertTriangle, Crown, Lock } from 'lucide-react'
import { getDaysUntilExpiry, getRenewalStatus } from '../services/billingService'
import type { Locale, UserDoc } from '../types/models'

export interface RenewalBannerProps {
  user: UserDoc
  locale: Locale
  now?: number
  lockedPocketCount?: number
  onRenewClick: () => void
}

export default function RenewalBanner({
  user,
  locale,
  now = Date.now(),
  lockedPocketCount = 0,
  onRenewClick,
}: RenewalBannerProps) {
  const status = getRenewalStatus(user, now)
  const daysLeft = getDaysUntilExpiry(user, now)
  const isEn = locale === 'en'

  if (status === 'none' && lockedPocketCount === 0) {
    return null
  }

  const isExpired = status === 'expired' || lockedPocketCount > 0
  const isUrgent = status === 'h1' || isExpired

  const badgeLabel = isExpired
    ? isEn
      ? 'Read-Only'
      : 'Baca-Saja'
    : `H-${Math.max(1, daysLeft ?? 1)}`

  const title = isExpired
    ? isEn
      ? 'Pro expired — your data is safe'
      : 'Masa Pro berakhir — data tetap aman'
    : status === 'h1'
      ? isEn
        ? 'Pro expires in 1 day (H-1)'
        : 'Masa Pro berakhir besok (H-1)'
      : isEn
        ? `Pro expires in ${daysLeft} days (H-${daysLeft})`
        : `Masa Pro berakhir ${daysLeft} hari lagi (H-${daysLeft})`

  const description = isExpired
    ? lockedPocketCount > 0
      ? isEn
        ? `${lockedPocketCount} extra pocket(s) are temporarily read-only. Renew via QRIS/VA to unlock immediately.`
        : `${lockedPocketCount} pocket tambahan sementara baca-saja. Perpanjang via QRIS/VA untuk langsung aktif lagi.`
      : isEn
        ? 'Your account is on Free mode. Renew anytime via QRIS/VA to restore full Pro & couple benefits.'
        : 'Akun kembali ke mode Free. Perpanjang kapan saja via QRIS/VA untuk aktifkan kembali Pro & pasangan.'
    : isEn
      ? 'Renew via QRIS/VA before expiry so all pockets, 12-month charts, and partner Pro stay active.'
      : 'Perpanjang via QRIS/VA sebelum berakhir agar semua pocket, grafik 12 bulan, dan Pro pasangan tetap aktif.'

  return (
    <div
      role="status"
      className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isUrgent
              ? 'bg-[var(--destructive-soft)] text-[var(--destructive-ink)]'
              : 'bg-[var(--warning-soft)] text-[var(--warning-ink)]'
          }`}
        >
          {isExpired ? (
            <Lock className="h-4 w-4" />
          ) : status === 'h1' ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <Crown className="h-4 w-4" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                isUrgent
                  ? 'bg-[var(--destructive-soft)] text-[var(--destructive-ink)]'
                  : 'bg-[var(--warning-soft)] text-[var(--warning-ink)]'
              }`}
            >
              {badgeLabel}
            </span>
            <p className="text-xs font-bold text-[var(--foreground)]">{title}</p>
          </div>

          <p className="text-xs font-normal leading-relaxed text-[var(--muted-foreground)]">
            {description}
          </p>

          <div className="pt-1">
            <button
              type="button"
              onClick={onRenewClick}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-3.5 py-2 text-xs font-bold text-[var(--primary-foreground)] transition"
            >
              <span>{isEn ? 'Renew Pro (QRIS / VA)' : 'Perpanjang Pro (QRIS / VA)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
