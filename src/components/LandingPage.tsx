import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  Check,
  Crown,
  HeartHandshake,
  Lock,
  ShieldCheck,
  Wallet,
  WifiOff,
  Zap,
} from 'lucide-react'
import { formatIdr } from '../lib/currency'
import {
  API_BASE_URL,
  DEFAULT_LAUNCH_CONFIG,
  type LaunchConfigData,
} from '../services/apiClient'
import type { Locale } from '../types/models'

export interface LandingPageProps {
  locale: Locale
  onChangeLocale: (locale: Locale) => void
  onSignInClick?: () => void
  onSignUpClick?: () => void
  onLogin?: () => void
  onRegister?: () => void
}

export default function LandingPage({
  locale,
  onChangeLocale,
  onSignInClick,
  onSignUpClick,
  onLogin,
  onRegister,
}: LandingPageProps) {
  const [launchConfig, setLaunchConfig] = useState<LaunchConfigData>(DEFAULT_LAUNCH_CONFIG)
  const isEn = locale === 'en'

  const handleSignIn = onSignInClick ?? onLogin ?? (() => undefined)
  const handleSignUp = onSignUpClick ?? onRegister ?? (() => undefined)

  useEffect(() => {
    let active = true
    async function loadConfig() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/launch-config`)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const contentType = (res.headers.get('content-type') || '').toLowerCase()
        if (!contentType.includes('application/json')) {
          throw new Error('Non-JSON launch config response')
        }
        const data = (await res.json()) as Partial<LaunchConfigData>
        if (active && data && typeof data === 'object') {
          setLaunchConfig({ ...DEFAULT_LAUNCH_CONFIG, ...data })
        }
      } catch {
        // Offline or backend unavailable: keep safe fallback pricing (Rp 299rb / 200 seats)
        if (active) {
          setLaunchConfig(DEFAULT_LAUNCH_CONFIG)
        }
      }
    }
    void loadConfig()
    return () => {
      active = false
    }
  }, [])

  const seatsRemaining = Math.max(
    0,
    launchConfig.lifetimeSeatCap - launchConfig.lifetimeSeatsClaimed,
  )
  const isBatch1 = launchConfig.lifetimeSeatsClaimed < launchConfig.batch1Cap
  const lifetimeSoldOut = seatsRemaining === 0 || Boolean(launchConfig.soldOut)
  const seatPct = Math.min(
    100,
    Math.round((launchConfig.lifetimeSeatsClaimed / Math.max(1, launchConfig.lifetimeSeatCap)) * 100),
  )

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]">
              <Wallet className="h-4.5 w-4.5" strokeWidth={2.1} />
            </div>
            <div>
              <p className="text-base font-extrabold leading-tight tracking-tight text-[var(--foreground)]">
                Expense Kita
              </p>
              <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                {isEn ? 'Solo & Couple Money Tracker' : 'Catat Harian & Pocket Pasangan'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-xl border border-[var(--border)] bg-[var(--muted)] p-0.5">
              {(['id', 'en'] as Locale[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onChangeLocale(l)}
                  className={`min-h-[36px] rounded-lg px-2.5 text-[11px] font-bold uppercase transition ${
                    locale === l
                      ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSignIn}
              className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition"
            >
              {isEn ? 'Sign In' : 'Masuk'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-12 px-4 py-10 pb-20">
        {/* Hero */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-10 shadow-[var(--shadow-card)] space-y-6 text-center">
          <h1 className="mx-auto max-w-2xl text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--foreground)] leading-tight text-balance">
            {isEn
              ? 'Log expenses in 5 seconds. Share pockets with your partner without losing privacy.'
              : 'Catat pengeluaran dalam 5 detik. Kelola pocket bareng pasangan tanpa kehilangan privasi.'}
          </h1>

          <p className="mx-auto max-w-xl text-sm sm:text-base font-normal text-[var(--muted-foreground)] leading-relaxed">
            {isEn
              ? 'Built for Indonesian Rupiah with a calculator keypad, 3-tier Pocket privacy (Private, Read-Only, Shared), QRIS/VA billing, and offline-ready PWA.'
              : 'Dirancang khusus Rupiah dengan kalkulator cepat (+000), 3 level privasi Pocket (Pribadi, Baca-Saja, Bersama), pembayaran QRIS/VA, dan PWA offline.'}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleSignUp}
              className="flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-6 py-3 text-sm font-bold text-[var(--primary-foreground)] shadow-sm active:scale-99 transition"
            >
              <span>{isEn ? 'Start Free Now' : 'Mulai Gratis Sekarang'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleSignIn}
              className="flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-6 py-3 text-sm font-bold text-[var(--foreground)] hover:border-[var(--primary)] transition"
            >
              <span>{isEn ? 'I already have an account' : 'Sudah punya akun? Masuk'}</span>
            </button>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2.5 shadow-[var(--shadow-card)]">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <Zap className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-extrabold text-[var(--foreground)]">
              {isEn ? '<5s QuickLog & Refund' : 'Catat <5 Detik & Refund'}
            </h2>
            <p className="text-xs font-normal text-[var(--muted-foreground)] leading-relaxed">
              {isEn
                ? 'Built-in calculator keypad, 000 shortcut, pocket transfers, and refund mode that offsets monthly spending accurately.'
                : 'Kalkulator bawaan, tombol 000, transfer antar-pocket, dan mode refund yang otomatis mengurangi pengeluaran bulan ini.'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2.5 shadow-[var(--shadow-card)]">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--info-soft)] text-[var(--info)]">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-extrabold text-[var(--foreground)]">
              {isEn ? '3-Tier Couple Privacy' : '3 Level Privasi Pasangan'}
            </h2>
            <p className="text-xs font-normal text-[var(--muted-foreground)] leading-relaxed">
              {isEn
                ? 'Keep Private wallets hidden, share Read-Only visibility, or collaborate in Shared pockets. Transfers from private stay masked.'
                : 'Dompet Pribadi tetap rahasia, Baca-Saja untuk transparansi, dan Bersama untuk belanja bareng. Transfer pribadi tetap tersamarkan.'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2.5 shadow-[var(--shadow-card)]">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--success-soft)] text-[var(--success)]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-extrabold text-[var(--foreground)]">
              {isEn ? '12-Month Insights & Offline PWA' : 'Ringkasan 12 Bulan & Offline'}
            </h2>
            <p className="text-xs font-normal text-[var(--muted-foreground)] leading-relaxed">
              {isEn
                ? 'Category drilldown, month-over-month comparisons, Excel export, and offline cache installed on your home screen.'
                : 'Drilldown kategori, perbandingan bulan lalu, ekspor Excel, dan tetap lancar dicatat saat sinyal susah.'}
            </p>
          </div>
        </section>

        {/* Pricing Section with Integrated Founding Progress */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--foreground)]">
                {isEn ? 'Simple Pricing — Pay via QRIS or VA' : 'Harga Transparan — Bayar via QRIS / VA'}
              </h2>
              <p className="text-xs sm:text-sm font-normal text-[var(--muted-foreground)]">
                {isEn
                  ? 'No surprise auto-debit. 1 Pro covers 2 accounts automatically when paired.'
                  : 'Tanpa auto-debit diam-diam. 1 Pro otomatis menanggung 2 akun pasangan.'}
              </p>
            </div>

            {/* Compact Founding Seat Progress Pill */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 space-y-1.5 sm:min-w-[260px]">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--foreground)]">
                  <Crown className="h-3.5 w-3.5 text-[var(--warning)]" />
                  <span>Founding Lifetime</span>
                </span>
                <span className="font-bold tabular-nums text-[var(--primary)]">
                  {lifetimeSoldOut
                    ? isEn
                      ? 'Sold Out'
                      : 'Habis'
                    : isEn
                      ? `${seatsRemaining}/${launchConfig.lifetimeSeatCap} left`
                      : `Sisa ${seatsRemaining}/${launchConfig.lifetimeSeatCap}`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all"
                  style={{ width: `${Math.max(4, seatPct)}%` }}
                />
              </div>
              <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                {isBatch1
                  ? isEn
                    ? `Batch 1 (${launchConfig.batch1Cap} seats): ${formatIdr(299_000)} · Batch 2: ${formatIdr(399_000)}`
                    : `Batch 1 (${launchConfig.batch1Cap} kursi): ${formatIdr(299_000)} · Batch 2: ${formatIdr(399_000)}`
                  : isEn
                    ? `Batch 2 active: ${formatIdr(launchConfig.currentLifetimePriceIdr)} one-time`
                    : `Batch 2 aktif: ${formatIdr(launchConfig.currentLifetimePriceIdr)} sekali bayar`}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Free */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col justify-between space-y-5 shadow-[var(--shadow-card)]">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Free
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-[var(--foreground)]">Rp 0</p>
                <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  {isEn ? 'Forever free for daily tracking' : 'Gratis selamanya untuk catat harian'}
                </p>
                <ul className="space-y-2 pt-2 text-xs font-medium text-[var(--muted-foreground)]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'Unlimited transactions' : 'Transaksi tanpa batas'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? '3 Pockets (max 1 Shared)' : '3 Pocket (maks 1 Bersama)'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? '3 custom categories' : '3 kategori custom'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'Last 3 months charts' : 'Grafik 3 bulan terakhir'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleSignUp}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 text-xs font-bold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition"
              >
                {isEn ? 'Start Free' : 'Mulai Gratis'}
              </button>
            </div>

            {/* Pro Monthly */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col justify-between space-y-5 shadow-[var(--shadow-card)]">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
                  {isEn ? 'Pro Monthly' : 'Pro Bulanan'}
                </p>
                <div className="flex items-baseline gap-1.5">
                  <p className="text-2xl font-extrabold tabular-nums text-[var(--foreground)]">
                    {formatIdr(launchConfig.currentMonthlyPriceIdr)}
                  </p>
                  {launchConfig.monthlyPromoActive && (
                    <span className="text-xs font-semibold tabular-nums text-[var(--subtle-foreground)] line-through">
                      Rp 39.000
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  {isEn ? '/ 30 days · 1 Pro = 2 Accounts' : '/ 30 hari · 1 Pro = 2 Akun'}
                </p>
                <ul className="space-y-2 pt-2 text-xs font-medium text-[var(--muted-foreground)]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'Unlimited Pockets & Categories' : 'Pocket & Kategori tanpa batas'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? '12-month yearly analytics' : 'Grafik tahunan 12 bulan'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'Read-Only privacy tier' : 'Privasi Baca-Saja pasangan'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleSignUp}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 text-xs font-bold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition"
              >
                {isEn ? 'Choose Monthly' : 'Pilih Bulanan'}
              </button>
            </div>

            {/* Pro Annual */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col justify-between space-y-5 shadow-[var(--shadow-card)]">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted-foreground)]">
                    {isEn ? 'Pro Annual' : 'Pro Tahunan'}
                  </p>
                  <span className="rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--success-ink)]">
                    {isEn ? 'Save 47%' : 'Hemat 47%'}
                  </span>
                </div>
                <p className="text-2xl font-extrabold tabular-nums text-[var(--foreground)]">
                  {formatIdr(launchConfig.annualPriceIdr)}
                </p>
                <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  {isEn ? '/ year · 1 Pro = 2 Accounts' : '/ tahun · 1 Pro = 2 Akun'}
                </p>
                <ul className="space-y-2 pt-2 text-xs font-medium text-[var(--muted-foreground)]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'All Pro features for 365 days' : 'Semua fitur Pro selama 365 hari'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'Partner inherits Pro free' : 'Pasangan otomatis dapat Pro'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{isEn ? 'H-3 & H-1 gentle reminders' : 'Pengingat H-3 & H-1, tanpa kaget'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleSignUp}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 text-xs font-bold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition"
              >
                {isEn ? 'Choose Annual' : 'Pilih Tahunan'}
              </button>
            </div>

            {/* Founding Lifetime — Single Accented Recommended Card */}
            <div className="rounded-2xl border-2 border-[var(--primary)] bg-[var(--surface)] p-5 flex flex-col justify-between space-y-5 shadow-[var(--shadow-card)]">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
                    Founding Lifetime
                  </p>
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--primary-hover)]">
                    {isBatch1 ? 'Batch 1' : 'Batch 2'}
                  </span>
                </div>
                <p className="text-2xl font-extrabold tabular-nums text-[var(--foreground)]">
                  {formatIdr(launchConfig.currentLifetimePriceIdr)}
                </p>
                <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  {isEn
                    ? `One-time · ${seatsRemaining} of ${launchConfig.lifetimeSeatCap} left`
                    : `Sekali bayar · Sisa ${seatsRemaining} dari ${launchConfig.lifetimeSeatCap}`}
                </p>
                <ul className="space-y-2 pt-2 text-xs font-medium text-[var(--muted-foreground)]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    <span>{isEn ? 'Lifetime Pro for 2 accounts' : 'Pro selamanya untuk 2 akun'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    <span>{isEn ? 'Founding member seat number' : 'Nomor kursi Founding member'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    <span>{isEn ? 'Never expires, zero renewals' : 'Tanpa perpanjangan selamanya'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                disabled={lifetimeSoldOut}
                onClick={handleSignUp}
                className="min-h-[44px] w-full rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] py-2.5 text-xs font-bold text-[var(--primary-foreground)] shadow-xs disabled:opacity-50 transition"
              >
                {lifetimeSoldOut
                  ? isEn
                    ? 'Batch Sold Out'
                    : 'Kursi Habis'
                  : isEn
                    ? 'Claim Founding Seat'
                    : 'Ambil Kursi Founding'}
              </button>
            </div>
          </div>
        </section>

        {/* Trust Bar */}
        <footer className="flex flex-wrap items-center justify-center gap-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 text-xs font-medium text-[var(--muted-foreground)]">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
            <span>{isEn ? 'Your data stays safe even after Pro ends' : 'Data tetap aman walau masa Pro habis'}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--primary)]" />
            <span>{isEn ? 'Private per-pocket access control' : 'Privasi terpisah per pocket'}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-[var(--muted-foreground)]" />
            <span>{isEn ? 'Installable Offline PWA' : 'Bisa diinstall sebagai PWA Offline'}</span>
          </span>
        </footer>
      </main>
    </div>
  )
}
