import { useState } from 'react'
import { Copy, Crown, Globe, HeartHandshake, LogOut, Plus, ShieldCheck, Sparkles, Tag, Trash2, Unlink, UserPlus, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatIdr } from '../lib/currency'
import { COPY } from '../lib/i18n'
import {
  acceptCoupleInvite,
  createCoupleInvite,
  unpairCouple,
} from '../services/apiClient'
import {
  buildMayarCheckoutUrl,
  canCreateCustomCategory,
  getDaysUntilExpiry,
  isProActive,
  PRICING_TIERS,
  TIER_LIMITS,
} from '../services/billingService'
import type { Category, Locale, UserDoc } from '../types/models'

interface ProfilPageProps {
  user: UserDoc
  customCategories: Category[]
  isDemoMode: boolean
  locale: Locale
  onChangeLocale: (locale: Locale) => void
  onToggleDemoCouple: () => void
  onCreateCategory: (draft: { label: string; emoji: string; color: string }) => void
  onDeleteCategory: (catId: string) => void
  onLogout?: () => void
  showUpgrade: boolean
  onSetShowUpgrade: (open: boolean) => void
}

const CAT_EMOJIS = ['🏷️', '☕', '🧋', '🛍️', '🚗', '🎮', '📚', '🐾', '💐', '🧾']
const CAT_COLORS = ['#0F766E', '#15803D', '#4338CA', '#B45309', '#0369A1', '#C83E4D']

export default function ProfilPage({
  user,
  customCategories,
  isDemoMode,
  locale,
  onChangeLocale,
  onToggleDemoCouple,
  onCreateCategory,
  onDeleteCategory,
  onLogout,
  showUpgrade,
  onSetShowUpgrade,
}: ProfilPageProps) {
  const t = COPY[locale]
  const hasPro = isProActive(user)
  const daysLeft = getDaysUntilExpiry(user)

  const [showCatModal, setShowCatModal] = useState(false)
  const [catLabel, setCatLabel] = useState('')
  const [catEmoji, setCatEmoji] = useState('🏷️')
  const [catColor, setCatColor] = useState('#0F766E')

  // Couple mode live state
  const [generatedCode, setGeneratedCode] = useState<string | null>(null)
  const [generatedExpiry, setGeneratedExpiry] = useState<number | null>(null)
  const [inviteInput, setInviteInput] = useState('')
  const [coupleBusy, setCoupleBusy] = useState(false)
  const [confirmUnpair, setConfirmUnpair] = useState(false)

  async function handleGenerateInvite() {
    if (isDemoMode) {
      toast(
        locale === 'en'
          ? 'Sign in to generate a live 6-character couple invite code.'
          : 'Masuk akun dulu untuk membuat kode undangan 6 huruf.',
      )
      return
    }
    setCoupleBusy(true)
    try {
      const res = await createCoupleInvite()
      if (!res || typeof res.code !== 'string' || !res.code.trim()) {
        throw new Error(
          locale === 'en'
            ? 'Couple API endpoint is unavailable on this host.'
            : 'Layanan Mode Pasangan belum tersedia di server ini.',
        )
      }
      setGeneratedCode(res.code.trim())
      setGeneratedExpiry(typeof res.expiresAt === 'number' ? res.expiresAt : null)
      toast.success(
        locale === 'en' ? 'Invite code ready (valid 24h)' : 'Kode undangan siap (berlaku 24 jam)',
      )
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Gagal membuat kode undangan')
    } finally {
      setCoupleBusy(false)
    }
  }

  async function handleAcceptInvite(e: React.FormEvent) {
    e.preventDefault()
    const normalized = inviteInput.trim().toUpperCase()
    if (normalized.length !== 6) {
      toast.error(
        locale === 'en' ? 'Enter a 6-character invite code' : 'Masukkan kode undangan 6 karakter',
      )
      return
    }
    if (isDemoMode) {
      onToggleDemoCouple()
      setInviteInput('')
      return
    }
    setCoupleBusy(true)
    try {
      const res = await acceptCoupleInvite(normalized)
      if (!res?.ok || !res?.coupleId) {
        throw new Error(
          locale === 'en'
            ? 'Couple API endpoint is unavailable on this host.'
            : 'Layanan Mode Pasangan belum tersedia di server ini.',
        )
      }
      setInviteInput('')
      setGeneratedCode(null)
      toast.success(
        locale === 'en'
          ? `Connected with ${res.partnerName || 'partner'}!`
          : `Terhubung dengan ${res.partnerName || 'pasangan'}!`,
      )
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Kode undangan tidak valid')
    } finally {
      setCoupleBusy(false)
    }
  }

  async function handleUnpair() {
    if (isDemoMode) {
      onToggleDemoCouple()
      setConfirmUnpair(false)
      return
    }
    setCoupleBusy(true)
    try {
      const res = await unpairCouple()
      if (!res?.ok) {
        throw new Error(
          locale === 'en'
            ? 'Couple API endpoint is unavailable on this host.'
            : 'Layanan Mode Pasangan belum tersedia di server ini.',
        )
      }
      setConfirmUnpair(false)
      setGeneratedCode(null)
      toast.success(
        locale === 'en'
          ? 'Unpaired. Shared history archived safely.'
          : 'Koneksi diputus. Riwayat bersama diarsipkan dengan aman.',
      )
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Gagal memutus pasangan')
    } finally {
      setCoupleBusy(false)
    }
  }

  const ownCustomCount = customCategories.filter(
    (c) => !c.ownerUid || c.ownerUid === user.uid,
  ).length

  function handleAddCategory(e: React.FormEvent) {
    e.preventDefault()
    if (!catLabel.trim()) return

    if (!canCreateCustomCategory(user, customCategories)) {
      toast.error(
        locale === 'en'
          ? `Free plan limit: max ${TIER_LIMITS.MAX_FREE_CUSTOM_CATS} custom categories`
          : `Paket Gratis maks ${TIER_LIMITS.MAX_FREE_CUSTOM_CATS} kategori custom`,
      )
      setShowCatModal(false)
      onSetShowUpgrade(true)
      return
    }

    onCreateCategory({
      label: catLabel.trim(),
      emoji: catEmoji,
      color: catColor,
    })
    setCatLabel('')
    setCatEmoji('🏷️')
  }

  return (
    <div className="space-y-4">
      {/* User & Language Card */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary)] text-base font-black text-[var(--primary-foreground)]">
              {user.profile.displayName[0]?.toUpperCase()}
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-[var(--ink)]">{user.profile.displayName}</h2>
              <p className="text-xs font-medium text-[var(--ink-light)]">{user.profile.email}</p>
            </div>
          </div>

          {/* Bilingual ID / EN Toggle */}
          <div className="flex items-center gap-1 rounded-xl bg-[var(--canvas)] p-1 border border-[var(--border-soft)]">
            <Globe className="ml-1.5 h-3.5 w-3.5 text-[var(--ink-light)]" />
            {(['id', 'en'] as Locale[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onChangeLocale(l)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  locale === l ? 'bg-[var(--surface)] text-[var(--rose)] shadow-2xs' : 'text-[var(--ink-mid)]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Plan Status & QRIS/VA Upgrade */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-[var(--gold)]" />
            <div>
              <p className="text-xs font-extrabold uppercase text-[var(--ink-mid)]">Plan</p>
              <p className="text-sm font-black text-[var(--ink)]">
                {user.billing.plan === 'pro_lifetime'
                  ? 'Founding Lifetime'
                  : hasPro
                    ? user.couple.inheritedPro
                      ? 'Pro · Ditanggung Pasangan'
                      : 'Pro Aktif'
                    : 'Free Plan'}
              </p>
            </div>
          </div>
          {daysLeft !== null && daysLeft <= 3 && (
            <span className="rounded-full bg-[var(--rose-light)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--rose)]">
              H-{Math.max(0, daysLeft)}
            </span>
          )}
        </div>

        <p className="text-xs font-semibold text-[var(--ink-mid)]">{t.upgradeBanner}</p>

        <button
          type="button"
          onClick={() => onSetShowUpgrade(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] py-2.5 text-xs font-extrabold text-[var(--primary-foreground)] shadow-xs active:scale-99 transition"
        >
          <Sparkles className="h-4 w-4" />
          <span>{hasPro ? 'Perpanjang / Lihat Paket' : 'Upgrade ke Pro (QRIS / VA)'}</span>
        </button>
      </section>

      {/* Custom Categories Manager Card */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[var(--rose)]" />
            <div>
              <h3 className="text-sm font-extrabold text-[var(--ink)]">
                {locale === 'en' ? 'Custom Categories' : 'Kategori Custom'}
              </h3>
              <p className="text-[11px] font-medium text-[var(--ink-light)]">
                {hasPro
                  ? `${customCategories.length} custom`
                  : `Free: ${ownCustomCount}/${TIER_LIMITS.MAX_FREE_CUSTOM_CATS}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="flex items-center gap-1 rounded-full bg-[var(--rose-pale)] border border-[var(--border)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--rose)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{locale === 'en' ? 'Manage' : 'Kelola'}</span>
          </button>
        </div>

        {customCategories.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {customCategories.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                style={{
                  borderColor: `${c.color}44`,
                  backgroundColor: `${c.color}15`,
                  color: 'var(--ink)',
                }}
              >
                <span>{c.emoji}</span>
                <span>{locale === 'en' ? c.labelEn : c.labelId}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Couple Mode Card */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HeartHandshake className="h-5 w-5 text-[var(--lavender)]" />
            <h3 className="text-sm font-extrabold text-[var(--ink)]">Mode Pasangan</h3>
          </div>
          {isDemoMode && (
            <button
              type="button"
              onClick={onToggleDemoCouple}
              className="rounded-full bg-[var(--lavender-light)] px-3 py-1 text-[11px] font-extrabold text-[var(--ink)]"
            >
              {user.couple.coupleId ? 'Preview Solo' : 'Preview Couple'}
            </button>
          )}
        </div>

        {user.couple.coupleId ? (
          <div className="space-y-2.5">
            <div className="rounded-2xl bg-[var(--lavender-light)]/50 p-3 text-xs font-semibold text-[var(--ink)] space-y-1">
              <p>
                {locale === 'en' ? 'Connected with ' : 'Terhubung dengan '}
                <span className="font-extrabold">{user.couple.partnerName}</span>
                {locale === 'en'
                  ? ' · Privacy controls active per pocket.'
                  : ' · Kontrol privasi aktif per pocket.'}
              </p>
              {user.couple.inheritedPro && (
                <p className="text-[11px] font-extrabold text-[var(--rose)]">
                  ✨ {locale === 'en' ? '1 Pro = 2 Accounts active via partner' : '1 Pro = 2 Akun aktif dari pasangan'}
                </p>
              )}
            </div>

            {!confirmUnpair ? (
              <button
                type="button"
                disabled={coupleBusy}
                onClick={() => setConfirmUnpair(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 py-2 text-[11px] font-extrabold text-[var(--ink-mid)] hover:border-[var(--border)] hover:text-[var(--rose)] transition"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>{locale === 'en' ? 'Unpair Partner' : 'Putuskan Pasangan'}</span>
              </button>
            ) : (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--rose-pale)] p-3 space-y-2">
                <p className="text-[11px] font-semibold text-[var(--ink)]">
                  {locale === 'en'
                    ? 'Unpairing archives the couple link and isolates shared pockets back to their owners. No transactions are deleted.'
                    : 'Memutus pasangan akan mengarsipkan koneksi dan mengembalikan pocket ke pemiliknya. Transaksi tidak dihapus.'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={coupleBusy}
                    onClick={handleUnpair}
                    className="min-h-[38px] rounded-xl bg-[var(--rose)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--primary-foreground)] disabled:opacity-60"
                  >
                    {coupleBusy
                      ? '...'
                      : locale === 'en'
                        ? 'Confirm Unpair'
                        : 'Ya, Putuskan'}
                  </button>
                  <button
                    type="button"
                    disabled={coupleBusy}
                    onClick={() => setConfirmUnpair(false)}
                    className="min-h-[38px] rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-bold text-[var(--ink-mid)]"
                  >
                    {locale === 'en' ? 'Cancel' : 'Batal'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs font-medium text-[var(--ink-mid)]">
              {locale === 'en'
                ? 'Invite your partner with a 6-character code (valid 24h) to share 1 Shared Pocket free, or unlock full couple mode with 1 Pro.'
                : 'Undang pasangan dengan kode 6 huruf (berlaku 24 jam) untuk berbagi 1 Pocket Bersama (gratis) atau penuh dengan 1 Pro.'}
            </p>

            {/* Generate 6-char invite code */}
            <div className="space-y-2">
              {generatedCode ? (
                <div className="flex items-center justify-between rounded-xl border border-dashed border-[var(--lavender)] bg-[var(--lavender-light)]/40 px-3 py-2.5">
                  <div>
                    <span className="font-mono text-base font-black tracking-widest text-[var(--ink)]">
                      {generatedCode}
                    </span>
                    {generatedExpiry && (
                      <p className="text-[10px] font-semibold text-[var(--ink-light)]">
                        {locale === 'en' ? 'Valid for 24 hours' : 'Berlaku 24 jam'}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedCode)
                      toast.success(locale === 'en' ? 'Invite code copied' : 'Kode undangan disalin')
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-xs font-extrabold text-[var(--lavender)] shadow-2xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{locale === 'en' ? 'Copy' : 'Salin'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={coupleBusy}
                  onClick={handleGenerateInvite}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--lavender)] bg-[var(--lavender-light)]/40 px-3 py-2 text-xs font-extrabold text-[var(--ink)] active:scale-99 transition disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4 text-[var(--lavender)]" />
                  <span>
                    {coupleBusy
                      ? locale === 'en'
                        ? 'Generating...'
                        : 'Membuat kode...'
                      : locale === 'en'
                        ? 'Generate 6-Char Invite Code'
                        : 'Buat Kode Undangan 6 Huruf'}
                  </span>
                </button>
              )}
            </div>

            {/* Accept partner's invite code */}
            <form onSubmit={handleAcceptInvite} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={6}
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder={locale === 'en' ? 'Enter 6-char code' : 'Masukkan kode 6 huruf'}
                className="min-h-[42px] flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--canvas)] px-3 py-2 font-mono text-xs font-bold uppercase tracking-widest text-[var(--ink)] outline-none focus:border-[var(--lavender)]"
              />
              <button
                type="submit"
                disabled={coupleBusy || inviteInput.trim().length !== 6}
                className="min-h-[42px] rounded-xl bg-[var(--ink)] px-4 py-2 text-xs font-extrabold text-[var(--primary-foreground)] disabled:opacity-40 transition"
              >
                {locale === 'en' ? 'Join' : 'Gabung'}
              </button>
            </form>
          </div>
        )}
      </section>

      {/* Connection Status */}
      <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-3.5 flex items-center gap-2.5 text-xs">
        <ShieldCheck className={`h-4 w-4 shrink-0 ${isDemoMode ? 'text-[var(--gold)]' : 'text-[var(--sage)]'}`} />
        <span className="font-semibold text-[var(--ink-mid)]">
          {isDemoMode
            ? t.demoBanner
            : locale === 'en'
              ? 'Synced & encrypted in the cloud'
              : 'Tersinkronisasi aman di cloud'}
        </span>
      </section>

      {!isDemoMode && onLogout && (
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3 text-xs font-extrabold text-[var(--rose)]"
        >
          <LogOut className="h-4 w-4" />
          <span>{locale === 'en' ? 'Sign Out' : 'Keluar'}</span>
        </button>
      )}

      {/* Custom Categories Modal */}
      {showCatModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
          onClick={() => setShowCatModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] p-5 pb-safe sm:pb-5 space-y-4 border border-[var(--border)] max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[var(--ink)]">
                {locale === 'en' ? 'Manage Categories' : 'Kelola Kategori Custom'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="text-[var(--ink-light)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {customCategories.length > 0 && (
              <div className="divide-y divide-[var(--border-soft)] rounded-2xl bg-[var(--surface)] border border-[var(--border-soft)] px-3">
                {customCategories.map((c) => {
                  const canDelete = !c.ownerUid || c.ownerUid === user.uid
                  return (
                    <div key={c.id} className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="text-lg">{c.emoji}</span>
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="text-xs font-extrabold text-[var(--ink)]">
                          {locale === 'en' ? c.labelEn : c.labelId}
                        </span>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(c.id)}
                          aria-label="Delete category"
                          className="p-1 text-[var(--ink-light)] hover:text-[var(--rose)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <form onSubmit={handleAddCategory} className="space-y-3">
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {CAT_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setCatEmoji(em)}
                    className={`h-9 w-9 shrink-0 rounded-xl border text-lg ${
                      catEmoji === em
                        ? 'border-[var(--rose)] bg-[var(--rose-light)]'
                        : 'border-[var(--border-soft)] bg-[var(--surface)]'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>

              <input
                type="text"
                required
                maxLength={50}
                value={catLabel}
                onChange={(e) => setCatLabel(e.target.value)}
                placeholder={locale === 'en' ? 'Category name (e.g. Coffee)' : 'Nama kategori (mis. Kopi)'}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-bold text-[var(--ink)]"
              />

              <div className="flex gap-2">
                {CAT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCatColor(c)}
                    className="h-7 w-7 rounded-full border-2"
                    style={{
                      backgroundColor: c,
                      borderColor: catColor === c ? 'var(--ink)' : 'transparent',
                    }}
                  />
                ))}
              </div>

              <button
                type="submit"
                className="w-full rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] py-3 text-sm font-extrabold text-[var(--primary-foreground)]"
              >
                {locale === 'en' ? 'Add Category' : 'Tambah Kategori'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upgrade Modal (Mayar QRIS / VA + Founding Lifetime 200-seat counter) */}
      {showUpgrade && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
          onClick={() => onSetShowUpgrade(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] p-5 pb-safe sm:pb-5 space-y-3 border border-[var(--border)]"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-[var(--ink)]">Upgrade Pro</h3>
                <p className="text-xs font-semibold text-[var(--rose)]">{t.upgradeBanner}</p>
              </div>
              <button
                type="button"
                onClick={() => onSetShowUpgrade(false)}
                aria-label="Close upgrade modal"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-[var(--border)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {PRICING_TIERS.map((tier) => {
                const url = buildMayarCheckoutUrl(tier, user)
                return (
                  <div
                    key={tier.id}
                    className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-[var(--foreground)]">
                          {locale === 'en' ? tier.nameEn : tier.nameId}
                        </span>
                        {(tier.badgeId || tier.badgeEn) && (
                          <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--warning-ink)]">
                            {locale === 'en' ? tier.badgeEn : tier.badgeId}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs font-bold tabular-nums text-[var(--muted-foreground)]">
                        {formatIdr(tier.priceIdr)}{' '}
                        <span className="font-medium text-[var(--subtle-foreground)]">
                          {locale === 'en' ? tier.periodEn : tier.periodId}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (url) {
                          window.open(url, '_blank', 'noopener,noreferrer')
                        } else {
                          toast(
                            locale === 'en'
                              ? 'QRIS/VA checkout link is being finalized. Contact support to activate Pro.'
                              : 'Link pembayaran QRIS/VA sedang disiapkan. Hubungi kami untuk aktivasi Pro.',
                          )
                        }
                      }}
                      className="min-h-[40px] rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 py-2 text-xs font-bold text-[var(--primary-foreground)] transition"
                    >
                      {locale === 'en' ? 'Choose' : 'Pilih'}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
