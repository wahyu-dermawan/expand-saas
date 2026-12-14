import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, HeartHandshake, Lock, Sparkles, Users, Wallet, X, Zap } from 'lucide-react'

export interface OnboardingModalProps {
  isOpen: boolean
  locale: 'id' | 'en'
  onClose: () => void
  onQuickLogClick?: () => void
  onGoToPockets?: () => void
}

type PrivacyTier = 'private' | 'readonly' | 'shared'
type PreviewScope = 'self' | 'partner' | 'combined'

export function OnboardingModal({
  isOpen,
  locale,
  onClose,
  onQuickLogClick,
  onGoToPockets,
}: OnboardingModalProps) {
  const [step, setStep] = useState(0)
  const [selectedTier, setSelectedTier] = useState<PrivacyTier>('shared')
  const [previewScope, setPreviewScope] = useState<PreviewScope>('combined')

  useEffect(() => {
    if (isOpen) {
      setStep(0)
      setSelectedTier('shared')
      setPreviewScope('combined')
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const isEn = locale === 'en'
  const totalSteps = 3

  const privacyDetails: Record<PrivacyTier, { title: string; desc: string; badge: string }> = {
    private: {
      title: isEn ? 'Private' : 'Pribadi',
      desc: isEn
        ? 'Only you can see and log in this pocket. Always hidden from Partner & Combined views.'
        : 'Hanya kamu yang lihat & catat. Selalu tersembunyi di mode Pasangan maupun Gabungan.',
      badge: isEn ? '100% Hidden' : '100% Rahasia',
    },
    readonly: {
      title: isEn ? 'Partner View' : 'Pasangan Lihat',
      desc: isEn
        ? 'Transparent for your partner to view, while only you can add or edit entries (Pro).'
        : 'Pasangan bisa memantau saldo & catatan, tapi hanya kamu yang bisa mencatat (Pro).',
      badge: 'Pro',
    },
    shared: {
      title: isEn ? 'Shared' : 'Bersama',
      desc: isEn
        ? 'Both you and your partner can view and log expenses together in real time.'
        : 'Kamu dan pasangan sama-sama bisa melihat dan mencatat transaksi secara real-time.',
      badge: isEn ? '1 Free Included' : '1 Gratis Tersedia',
    },
  }

  const scopeDetails: Record<PreviewScope, string> = {
    self: isEn
      ? 'Shows your Private, Partner-View, and Shared pockets.'
      : 'Menampilkan pocket Pribadi, Pasangan Lihat, dan Bersama milikmu.',
    partner: isEn
      ? "Shows your partner's Shared and Partner-View pockets (their Private stays hidden)."
      : 'Menampilkan pocket Bersama & Pasangan Lihat milik pasangan (Pribadi tetap rahasia).',
    combined: isEn
      ? 'Combines Shared & Partner-View totals — Private pockets are strictly excluded.'
      : 'Menggabungkan pocket Bersama & Pasangan Lihat — pocket Pribadi tetap tersembunyi.',
  }

  function handleQuickLogAction() {
    onClose()
    onQuickLogClick?.()
  }

  function handlePocketsAction() {
    onClose()
    onGoToPockets?.()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Welcome tour' : 'Panduan mulai'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] p-5 pb-safe sm:pb-5 border border-[var(--border)] shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-[var(--ink-mid)]/30 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--rose-light)] px-3 py-1 text-xs font-extrabold text-[var(--rose)]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {step + 1} / {totalSteps}
            </span>
          </span>

          <div className="flex items-center gap-1">
            {step < totalSteps - 1 && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl px-3 text-xs font-extrabold text-[var(--ink-mid)] hover:text-[var(--ink)] transition"
              >
                {isEn ? 'Skip' : 'Lewati'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close tour' : 'Tutup panduan'}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)] hover:text-[var(--ink)] transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Step 1: Pockets & 3-Tier Privacy */}
        {step === 0 && (
          <div className="space-y-3.5">
            <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--rose-light)] text-[var(--rose)]">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[var(--ink)]">
                    {isEn ? 'Pockets & 3-Tier Privacy' : 'Pocket & 3 Level Privasi'}
                  </h2>
                  <p className="text-xs font-semibold text-[var(--ink-mid)]">
                    {isEn
                      ? 'Separate Wallet, Monthly Cap, or Goal pockets'
                      : 'Pisahkan dompet, budget bulanan, dan target tabungan'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'private', icon: Lock, label: isEn ? 'Private' : 'Pribadi' },
                    { id: 'readonly', icon: Eye, label: isEn ? 'View' : 'Lihat' },
                    { id: 'shared', icon: Users, label: isEn ? 'Shared' : 'Bersama' },
                  ] as { id: PrivacyTier; icon: typeof Lock; label: string }[]
                ).map((item) => {
                  const active = selectedTier === item.id
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedTier(item.id)}
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-extrabold transition ${
                        active
                          ? 'border-[var(--rose)] bg-[var(--surface)] text-[var(--rose)] shadow-xs'
                          : 'border-[var(--border-soft)] bg-[var(--surface)]/70 text-[var(--ink-mid)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[var(--ink)]">
                    {privacyDetails[selectedTier].title}
                  </span>
                  <span className="rounded-full bg-[var(--lavender-light)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--info-ink)]">
                    {privacyDetails[selectedTier].badge}
                  </span>
                </div>
                <p className="text-xs font-medium leading-relaxed text-[var(--ink-mid)]">
                  {privacyDetails[selectedTier].desc}
                </p>
              </div>
            </div>

            <p className="px-1 text-xs font-semibold text-[var(--ink-mid)] text-center">
              {isEn
                ? 'Free plan includes 3 active Pockets (up to 1 Shared Pocket) & unlimited transactions.'
                : 'Paket Gratis sudah termasuk 3 Pocket aktif (maks 1 Pocket Bersama) & transaksi tanpa batas.'}
            </p>
          </div>
        )}

        {/* Step 2: <5s QuickLog + 000 / Math / Refund / Transfers */}
        {step === 1 && (
          <div className="space-y-3.5">
            <div className="rounded-3xl border border-[var(--sage)]/30 bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--sage-light)] text-[var(--success-ink)]">
                  <Zap className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[var(--ink)]">
                    {isEn ? 'Log in Under 5 Seconds' : 'Catat dalam <5 Detik'}
                  </h2>
                  <p className="text-xs font-semibold text-[var(--ink-mid)]">
                    {isEn
                      ? 'Built-in math keypad, 000 shortcut, refunds & transfers'
                      : 'Kalkulator cepat, tombol 000, refund & transfer antar-pocket'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-[var(--canvas)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--ink-mid)]">
                    25000+5000
                  </span>
                  <span className="text-base font-black text-[var(--ink)] tabular-nums">
                    = Rp 30.000
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[var(--gold-light)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--warning-ink)]">
                    000 {isEn ? 'shortcut' : 'cepat'}
                  </span>
                  <span className="rounded-full bg-[var(--sage-light)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--success-ink)]">
                    Refund / Cashback
                  </span>
                  <span className="rounded-full bg-[var(--lavender-light)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--info-ink)]">
                    {isEn ? 'Paired Transfer' : 'Transfer Berpasangan'}
                  </span>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs font-medium text-[var(--ink-mid)]">
                <li>
                  •{' '}
                  {isEn
                    ? 'Refund offsets this month’s spending without inflating income.'
                    : 'Mode Refund otomatis mengurangi pengeluaran bulan ini tanpa mengacaukan pemasukan.'}
                </li>
                <li>
                  •{' '}
                  {isEn
                    ? 'Transferring Private → Shared masks your private pocket name automatically.'
                    : 'Transfer dari Pribadi → Bersama otomatis menyamarkan nama pocket pribadimu.'}
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* Step 3: Couple Mode 1 Pro = 2 Akun & Scope Switcher */}
        {step === 2 && (
          <div className="space-y-3.5">
            <div className="rounded-3xl border border-[var(--lavender)]/35 bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--lavender-light)] text-[var(--info-ink)]">
                  <HeartHandshake className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[var(--ink)]">
                    {isEn ? 'Couple Mode: 1 Pro = 2 Accounts' : 'Mode Pasangan: 1 Pro = 2 Akun'}
                  </h2>
                  <p className="text-xs font-semibold text-[var(--ink-mid)]">
                    {isEn
                      ? 'Pair with a 6-char code and share Pro automatically'
                      : 'Sambungkan lewat kode 6 karakter — Pro aktif untuk berdua'}
                  </p>
                </div>
              </div>

              <div className="flex rounded-2xl border border-[var(--border)] bg-[var(--rose-pale)] p-1">
                {(
                  [
                    { id: 'self', label: isEn ? 'You' : 'Kamu' },
                    { id: 'partner', label: isEn ? 'Partner' : 'Pasangan' },
                    { id: 'combined', label: isEn ? 'Combined' : 'Gabungan' },
                  ] as { id: PreviewScope; label: string }[]
                ).map((s) => {
                  const active = previewScope === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setPreviewScope(s.id)}
                      className={`min-h-[44px] flex-1 rounded-xl px-2 text-xs font-extrabold transition ${
                        active ? 'bg-[var(--surface)] text-[var(--rose)] shadow-xs' : 'text-[var(--ink-mid)]'
                      }`}
                    >
                      {s.label}
                    </button>
                  )
                })}
              </div>

              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-3">
                <p className="text-xs font-medium leading-relaxed text-[var(--ink-mid)]">
                  {scopeDetails[previewScope]}
                </p>
              </div>
            </div>

            <p className="px-1 text-xs font-semibold text-[var(--ink-mid)] text-center">
              {isEn
                ? 'When one partner upgrades to Pro, both accounts unlock unlimited Pockets, 12-month charts, and Excel export.'
                : 'Saat salah satu upgrade ke Pro, kedua akun otomatis menikmati Pocket tanpa batas, grafik 12 bulan, dan export Excel.'}
            </p>
          </div>
        )}

        {/* Step Dots */}
        <div className="flex items-center justify-center gap-1">
          {[0, 1, 2].map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`${isEn ? 'Step' : 'Langkah'} ${idx + 1}`}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center"
            >
              <span
                className={`h-2 rounded-full transition-all ${
                  step === idx ? 'w-6 bg-[var(--rose)]' : 'w-2 bg-[var(--rose-light)]'
                }`}
              />
            </button>
          ))}
        </div>

        {/* Footer Actions */}
        {step < totalSteps - 1 ? (
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-4 text-xs font-extrabold text-[var(--ink-mid)] hover:text-[var(--ink)] transition"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{isEn ? 'Back' : 'Kembali'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] shadow-sm active:scale-99 transition"
            >
              <span>{isEn ? 'Next' : 'Lanjut'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-4 text-xs font-extrabold text-[var(--ink-mid)] hover:text-[var(--ink)] transition"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{isEn ? 'Back' : 'Kembali'}</span>
              </button>
              <button
                type="button"
                onClick={onQuickLogClick ? handleQuickLogAction : onClose}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] shadow-sm active:scale-99 transition"
              >
                <span>
                  {onQuickLogClick
                    ? isEn
                      ? 'Log First Expense (<5s)'
                      : 'Catat Pertama (<5 dtk)'
                    : isEn
                      ? 'Get Started'
                      : 'Mulai Pakai'}
                </span>
              </button>
            </div>
            {onGoToPockets && (
              <button
                type="button"
                onClick={handlePocketsAction}
                className="flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-extrabold text-[var(--ink)] hover:bg-[var(--rose-pale)] transition"
              >
                {isEn ? 'Set Up Pockets First' : 'Atur Pocket Dulu'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default OnboardingModal
