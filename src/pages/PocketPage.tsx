import { useEffect, useMemo, useState } from 'react'
import { Calendar, ChevronDown, Eye, Lock, Pencil, Plus, Sparkles, Users, X } from 'lucide-react'
import toast from 'react-hot-toast'
import EntityIcon from '../components/EntityIcon'
import IconStudioPicker from '../components/IconStudioPicker'
import SinkingFundTemplates from '../components/SinkingFundTemplates'
import { formatCompactIdr, formatIdr, parseIdr } from '../lib/currency'
import {
  computeDailySafeToSpend,
  computeDefaultTargetDate,
  computeSinkingMonthlySetAside,
  isLiquidSavingsPocket,
  type SinkingFundTemplate,
} from '../lib/financialCraft'
import { COPY } from '../lib/i18n'
import { computePocketMetrics, filterPocketsByScope } from '../lib/pocketMath'
import { canCreatePocket, isProActive, TIER_LIMITS } from '../services/billingService'
import type { PocketEditableFields } from '../services/supabaseDataService'
import type {
  CoupleScope,
  Locale,
  Pocket,
  PocketMode,
  PocketVisibility,
  SinkingTemplateId,
  Transaction,
  UserDoc,
} from '../types/models'

export interface PocketSoftDowngrade {
  isDowngraded: boolean
  lockedPocketIds: Set<string>
  canCreatePocket: boolean
  canUseShared: boolean
}

interface PocketPageProps {
  user: UserDoc
  pockets: Pocket[]
  transactions: Transaction[]
  scope: CoupleScope
  monthKey: string
  hideAmounts: boolean
  locale: Locale
  onCreatePocket: (
    pocket: Omit<Pocket, 'id' | 'createdAt' | 'ownerUid' | 'coupleId' | 'readableUids' | 'writableUids'>,
  ) => void
  onUpdatePocket: (pocket: Pocket, updates: PocketEditableFields) => void
  onArchivePocket: (pocketId: string) => void
  onOpenUpgrade: () => void
  onOpenRitualGajian?: () => void
  softDowngrade?: PocketSoftDowngrade
}

const DEFAULT_POCKET_COLOR = '#0F766E'

export default function PocketPage({
  user,
  pockets,
  transactions,
  scope,
  monthKey,
  hideAmounts,
  locale,
  onCreatePocket,
  onUpdatePocket,
  onArchivePocket,
  onOpenUpgrade,
  onOpenRitualGajian,
  softDowngrade,
}: PocketPageProps) {
  const t = COPY[locale]
  const [showModal, setShowModal] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [editingPocket, setEditingPocket] = useState<Pocket | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('icon:wallet')
  const [color, setColor] = useState(DEFAULT_POCKET_COLOR)
  const [mode, setMode] = useState<PocketMode>('wallet')
  const [visibility, setVisibility] = useState<PocketVisibility>('private')
  const [initialRaw, setInitialRaw] = useState('')
  const [targetRaw, setTargetRaw] = useState('')
  const [formTargetDate, setFormTargetDate] = useState('')
  const [formSinkingTemplateId, setFormSinkingTemplateId] = useState<SinkingTemplateId | null>(null)
  const [formIsLiquidSavings, setFormIsLiquidSavings] = useState(true)
  const [liquidTouched, setLiquidTouched] = useState(false)

  useEffect(() => {
    if (!showModal) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowModal(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showModal])

  const visiblePockets = useMemo(
    () => filterPocketsByScope(pockets, scope, user.uid),
    [pockets, scope, user.uid],
  )

  const computed = useMemo(
    () => visiblePockets.map((p) => computePocketMetrics(p, transactions, monthKey, user.uid)),
    [visiblePockets, transactions, monthKey, user.uid],
  )

  const personalComputed = computed.filter((c) => c.pocket.visibility !== 'shared')
  const sharedComputed = computed.filter((c) => c.pocket.visibility === 'shared')
  const activeOwnCount = pockets.filter((p) => !p.archived && p.ownerUid === user.uid).length
  const hasPro = isProActive(user)

  const hasPartnerEntries = useMemo(() => {
    if (!editingPocket) return false
    return transactions.some(
      (tx) => tx.pocketId === editingPocket.id && tx.createdByUid !== editingPocket.ownerUid,
    )
  }, [editingPocket, transactions])

  function openCreateModal() {
    if (softDowngrade && !softDowngrade.canCreatePocket) {
      toast.error(
        locale === 'en'
          ? 'Free plan pocket limit reached. Upgrade to Pro or archive an older pocket.'
          : 'Batas pocket Gratis tercapai. Upgrade Pro atau arsipkan pocket lama.',
      )
      onOpenUpgrade()
      return
    }
    setEditingPocket(null)
    setName('')
    setIcon('icon:wallet')
    setColor(DEFAULT_POCKET_COLOR)
    setMode('wallet')
    setVisibility('private')
    setInitialRaw('')
    setTargetRaw('')
    setFormTargetDate('')
    setFormSinkingTemplateId(null)
    setFormIsLiquidSavings(true)
    setLiquidTouched(false)
    setShowModal(true)
  }

  function openTemplateModal(template: SinkingFundTemplate) {
    if (softDowngrade && !softDowngrade.canCreatePocket) {
      toast.error(
        locale === 'en'
          ? 'Free plan pocket limit reached. Upgrade to Pro or archive an older pocket.'
          : 'Batas pocket Gratis tercapai. Upgrade Pro atau arsipkan pocket lama.',
      )
      onOpenUpgrade()
      return
    }
    const gate = canCreatePocket(user, pockets, 'private')
    if (!gate.allowed) {
      toast.error(
        locale === 'en' ? 'Free plan limit: max 3 Pockets' : 'Paket Gratis maks 3 Pocket',
      )
      onOpenUpgrade()
      return
    }
    setEditingPocket(null)
    setName(locale === 'en' ? template.nameEn : template.nameId)
    setIcon(template.icon)
    setColor(template.color)
    setMode('goal')
    setVisibility('private')
    setInitialRaw('')
    setTargetRaw(String(template.defaultTargetIdr))
    setFormTargetDate(computeDefaultTargetDate(template.defaultMonthsAhead))
    setFormSinkingTemplateId(template.id)
    setFormIsLiquidSavings(false)
    setLiquidTouched(true)
    setShowModal(true)
  }

  function openEditModal(pocket: Pocket) {
    if (softDowngrade?.lockedPocketIds.has(pocket.id)) {
      toast.error(
        locale === 'en'
          ? 'This pocket is read-only on Free. Upgrade to Pro to edit.'
          : 'Pocket ini hanya-baca di paket Gratis. Upgrade Pro untuk mengedit.',
      )
      onOpenUpgrade()
      return
    }
    setEditingPocket(pocket)
    setName(pocket.name)
    setIcon(pocket.icon)
    setColor(pocket.color)
    setMode(pocket.mode)
    setVisibility(pocket.visibility)
    setInitialRaw(pocket.initialBalance ? String(pocket.initialBalance) : '')
    const target = pocket.mode === 'budget' ? pocket.monthlyBudget : pocket.targetAmount
    setTargetRaw(target ? String(target) : '')
    setFormTargetDate(pocket.targetDate ?? '')
    setFormSinkingTemplateId(pocket.sinkingTemplateId ?? null)
    setFormIsLiquidSavings(isLiquidSavingsPocket(pocket))
    setLiquidTouched(true)
    setShowModal(true)
  }

  function handleModeChange(nextMode: PocketMode) {
    setMode(nextMode)
    if (!editingPocket && !liquidTouched) {
      setFormIsLiquidSavings(nextMode === 'wallet')
    }
  }

  function visibilityBadge(vis: PocketVisibility) {
    if (vis === 'shared') {
      return { label: t.visibilityShared, Icon: Users, bg: 'var(--info-soft)', color: 'var(--info-ink)' }
    }
    if (vis === 'readonly') {
      return { label: t.visibilityReadonly, Icon: Eye, bg: 'var(--warning-soft)', color: 'var(--warning-ink)' }
    }
    return { label: t.visibilityPrivate, Icon: Lock, bg: 'var(--muted)', color: 'var(--muted-foreground)' }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return

    const targetNum = parseIdr(targetRaw)

    if (editingPocket) {
      if (softDowngrade?.lockedPocketIds.has(editingPocket.id)) {
        toast.error(
          locale === 'en'
            ? 'This pocket is read-only on Free. Upgrade to Pro to edit.'
            : 'Pocket ini hanya-baca di paket Gratis. Upgrade Pro untuk mengedit.',
        )
        setShowModal(false)
        onOpenUpgrade()
        return
      }

      const isOwner = editingPocket.ownerUid === user.uid
      if (
        isOwner &&
        hasPartnerEntries &&
        editingPocket.visibility !== 'private' &&
        ((editingPocket.visibility === 'shared' && visibility !== 'shared') ||
          visibility === 'private')
      ) {
        toast.error(
          locale === 'en'
            ? 'Partner entries exist — archive this pocket instead of changing visibility'
            : 'Sudah ada transaksi pasangan — arsipkan pocket ini daripada ubah visibility',
        )
        return
      }

      if (
        isOwner &&
        softDowngrade &&
        !softDowngrade.canUseShared &&
        visibility === 'shared' &&
        editingPocket.visibility !== 'shared'
      ) {
        toast.error(
          locale === 'en'
            ? 'Free plan allows 1 Shared Pocket'
            : 'Paket Gratis maks 1 Pocket Bersama',
        )
        setShowModal(false)
        onOpenUpgrade()
        return
      }

      if (isOwner && !hasPro && visibility !== editingPocket.visibility) {
        if (visibility === 'readonly') {
          toast.error(locale === 'en' ? 'Partner-View pockets require Pro' : 'Visibility Pasangan Lihat khusus Pro')
          setShowModal(false)
          onOpenUpgrade()
          return
        }
        if (visibility === 'shared') {
          const sharedCount = pockets.filter(
            (p) => !p.archived && p.id !== editingPocket.id && p.visibility === 'shared',
          ).length
          if (sharedCount >= TIER_LIMITS.MAX_FREE_SHARED_POCKETS) {
            toast.error(locale === 'en' ? 'Free plan allows 1 Shared Pocket' : 'Paket Gratis maks 1 Pocket Bersama')
            setShowModal(false)
            onOpenUpgrade()
            return
          }
        }
      }

      const normalizedTargetDate = mode === 'goal' ? formTargetDate.trim() || null : null
      const normalizedTemplateId = mode === 'goal' ? (formSinkingTemplateId ?? null) : null
      const normalizedLiquidSavings = mode === 'budget' ? false : formIsLiquidSavings

      const updates: PocketEditableFields = {
        name: name.trim(),
        icon,
        color,
        mode,
        initialBalance: parseIdr(initialRaw),
        monthlyBudget: mode === 'budget' ? targetNum || 1_000_000 : null,
        targetAmount: mode === 'goal' ? targetNum || 5_000_000 : null,
        targetDate: normalizedTargetDate,
        sinkingTemplateId: normalizedTemplateId,
        isLiquidSavings: normalizedLiquidSavings,
      }
      if (isOwner) updates.visibility = visibility

      onUpdatePocket(editingPocket, updates)
      setShowModal(false)
      setEditingPocket(null)
      return
    }

    if (softDowngrade && !softDowngrade.canCreatePocket) {
      toast.error(
        locale === 'en'
          ? 'Free plan pocket limit reached. Upgrade to Pro or archive an older pocket.'
          : 'Batas pocket Gratis tercapai. Upgrade Pro atau arsipkan pocket lama.',
      )
      setShowModal(false)
      onOpenUpgrade()
      return
    }

    if (softDowngrade && !softDowngrade.canUseShared && visibility === 'shared') {
      toast.error(locale === 'en' ? 'Free plan allows 1 Shared Pocket' : 'Paket Gratis maks 1 Pocket Bersama')
      setShowModal(false)
      onOpenUpgrade()
      return
    }

    const gate = canCreatePocket(user, pockets, visibility)
    if (!gate.allowed) {
      if (gate.reason === 'readonly_pro_only') {
        toast.error(locale === 'en' ? 'Partner-View pockets require Pro' : 'Visibility Pasangan Lihat khusus Pro')
      } else if (gate.reason === 'shared_limit') {
        toast.error(locale === 'en' ? 'Free plan allows 1 Shared Pocket' : 'Paket Gratis maks 1 Pocket Bersama')
      } else {
        toast.error(locale === 'en' ? 'Free plan limit: max 3 Pockets' : 'Paket Gratis maks 3 Pocket')
      }
      setShowModal(false)
      onOpenUpgrade()
      return
    }

    const normalizedTargetDate = mode === 'goal' ? formTargetDate.trim() || null : null
    const normalizedTemplateId = mode === 'goal' ? (formSinkingTemplateId ?? null) : null
    const normalizedLiquidSavings = mode === 'budget' ? false : formIsLiquidSavings

    onCreatePocket({
      name: name.trim(),
      icon,
      color,
      mode,
      visibility,
      initialBalance: parseIdr(initialRaw),
      monthlyBudget: mode === 'budget' ? targetNum || 1_000_000 : null,
      targetAmount: mode === 'goal' ? targetNum || 5_000_000 : null,
      targetDate: normalizedTargetDate,
      sinkingTemplateId: normalizedTemplateId,
      isLiquidSavings: normalizedLiquidSavings,
      archived: false,
    })
    setShowModal(false)
  }

  function renderCard(item: (typeof computed)[number]) {
    const { pocket, balance, monthExpense, progressPct, myMonthExpense } = item
    const vis = visibilityBadge(pocket.visibility)
    const VisIcon = vis.Icon
    const isOwner = pocket.ownerUid === user.uid
    const canWrite = pocket.writableUids.includes(user.uid)
    const canArchive = isOwner && activeOwnCount > 1
    const isLockedPocket = Boolean(softDowngrade?.lockedPocketIds.has(pocket.id))

    const dailyPace =
      pocket.mode === 'budget' && pocket.monthlyBudget && pocket.monthlyBudget > 0
        ? computeDailySafeToSpend(pocket, transactions, monthKey)
        : null

    const sinkingPace =
      pocket.mode === 'goal' &&
      Boolean(pocket.targetDate) &&
      Boolean(pocket.targetAmount && pocket.targetAmount > 0)
        ? computeSinkingMonthlySetAside({
            targetAmount: pocket.targetAmount ?? null,
            currentBalance: balance,
            targetDate: pocket.targetDate,
          })
        : null

    return (
      <div
        key={pocket.id}
        className={`rounded-2xl border bg-[var(--surface)] p-4 space-y-2.5 shadow-2xs ${
          isLockedPocket ? 'border-[var(--gold)]/35 bg-[var(--surface)]' : 'border-[var(--border-soft)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <EntityIcon value={pocket.icon} color={pocket.color} size="md" variant="soft" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="truncate text-sm font-extrabold text-[var(--ink)]">{pocket.name}</h3>
                {isLockedPocket && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold-light)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--warning-ink)]">
                    🔒 {locale === 'en' ? 'Read-Only' : 'Hanya Baca'}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{ backgroundColor: vis.bg, color: vis.color }}
                >
                  <VisIcon className="h-2.5 w-2.5" />
                  {vis.label}
                </span>
                <span className="text-[10px] font-bold uppercase text-[var(--ink-mid)]">
                  {pocket.mode}
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="text-sm font-black text-[var(--ink)] tabular-nums">
              {formatIdr(balance, hideAmounts)}
            </div>
            {pocket.visibility === 'shared' && (
              <div className="text-[10px] font-semibold text-[var(--ink-mid)]">
                {locale === 'en' ? 'You logged' : 'Kamu catat'} {formatIdr(myMonthExpense, hideAmounts)}
              </div>
            )}
          </div>
        </div>

        {/* Budget Cap or Savings Goal Bar */}
        {progressPct !== null && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-bold text-[var(--ink-mid)]">
              <span>
                {pocket.mode === 'budget'
                  ? `${locale === 'en' ? 'Month spend' : 'Keluar bulan ini'}: ${formatIdr(monthExpense, hideAmounts)}`
                  : `${locale === 'en' ? 'Saved' : 'Terkumpul'}: ${progressPct}%`}
              </span>
              <span>
                {pocket.mode === 'budget' && pocket.monthlyBudget
                  ? `${locale === 'en' ? 'Cap' : 'Limit'} ${formatIdr(pocket.monthlyBudget, hideAmounts)}`
                  : pocket.targetAmount
                    ? `Target ${formatIdr(pocket.targetAmount, hideAmounts)}`
                    : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--canvas)]">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, progressPct)}%`,
                  backgroundColor:
                    pocket.mode === 'budget' && progressPct >= 90 ? 'var(--destructive)' : pocket.color,
                }}
              />
            </div>
          </div>
        )}

        {/* F2: Aman Jajan Hari Ini (Budget Pocket Daily Pace) */}
        {dailyPace && dailyPace.status !== 'past_month' && dailyPace.status !== 'not_budget' && (
          <div
            className={`rounded-xl border px-3 py-2 text-[11px] font-bold tabular-nums ${
              dailyPace.status === 'over_budget'
                ? 'border-[var(--destructive)]/25 bg-[var(--destructive-soft)] text-[var(--destructive-ink)]'
                : dailyPace.overspentToday && dailyPace.status === 'recalibrated'
                  ? 'border-[var(--warning)]/25 bg-[var(--warning-soft)] text-[var(--warning-ink)]'
                  : 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary)]'
            }`}
          >
            {dailyPace.status === 'over_budget'
              ? t.capReachedLabel
              : dailyPace.overspentToday && dailyPace.status === 'recalibrated'
                ? locale === 'en'
                  ? `${t.recalibratedPrefix} Rp ${formatCompactIdr(dailyPace.dailySafeToSpend, hideAmounts)}${t.perDaySuffix} · ${dailyPace.displayRemainingDays} days ${t.daysLeftLabel}`
                  : `${t.recalibratedPrefix} Rp ${formatCompactIdr(dailyPace.dailySafeToSpend, hideAmounts)}${t.perDaySuffix} · ${t.daysLeftLabel} ${dailyPace.displayRemainingDays} hari`
                : locale === 'en'
                  ? `${t.safePrefix} Rp ${formatCompactIdr(dailyPace.dailySafeToSpend, hideAmounts)}${t.perDaySuffix} · ${dailyPace.displayRemainingDays} days ${t.daysLeftLabel}`
                  : `${t.safePrefix} Rp ${formatCompactIdr(dailyPace.dailySafeToSpend, hideAmounts)}${t.perDaySuffix} · ${t.daysLeftLabel} ${dailyPace.displayRemainingDays} hari`}
          </div>
        )}

        {/* F5: Goal Monthly Set-Aside */}
        {sinkingPace &&
          (sinkingPace.isGoalReached ||
            (sinkingPace.monthlySetAside !== null && sinkingPace.monthsRemaining !== null)) && (
          <div
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold tabular-nums ${
              sinkingPace.isGoalReached
                ? 'border-[var(--success)]/25 bg-[var(--success-soft)] text-[var(--success-ink)]'
                : 'border-[var(--border)] bg-[var(--cream)] text-[var(--foreground)]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <span>
              {sinkingPace.isGoalReached
                ? t.sinkingGoalReached
                : sinkingPace.monthlySetAside !== null && sinkingPace.monthsRemaining !== null
                  ? `${t.sinkingSetAsidePrefix} Rp ${formatCompactIdr(sinkingPace.monthlySetAside, hideAmounts)}${locale === 'en' ? '/mo' : '/bln'} · ${sinkingPace.monthsRemaining} ${t.sinkingMonthsLeftSuffix}`
                  : ''}
            </span>
          </div>
        )}

        {(canWrite || canArchive) && (
          <div className="flex items-center justify-end gap-2 pt-1">
            {canWrite && (
              isLockedPocket ? (
                <button
                  type="button"
                  onClick={() => openEditModal(pocket)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-[var(--gold-light)]/70 px-3 text-xs font-bold text-[var(--warning-ink)] hover:bg-[var(--gold-light)] transition"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{locale === 'en' ? 'Unlock Pro' : 'Buka Pro'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openEditModal(pocket)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[var(--ink-mid)] hover:bg-[var(--canvas)] hover:text-[var(--ink)] transition"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
              )
            )}
            {canArchive && (
              <button
                type="button"
                onClick={() => onArchivePocket(pocket.id)}
                className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-xs font-bold text-[var(--ink-mid)] hover:bg-[var(--rose-pale)] hover:text-[var(--rose)] transition"
              >
                {locale === 'en' ? 'Archive' : 'Arsipkan'}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const isNonOwnerEdit = Boolean(editingPocket && editingPocket.ownerUid !== user.uid)
  const isEmptyState = personalComputed.length === 0 && sharedComputed.length === 0

  return (
    <div className="space-y-4">
      {softDowngrade?.isDowngraded && (
        <div className="rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold-light)]/70 p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold text-[var(--warning-ink)]">
                🔒 {locale === 'en' ? 'Read-Only Mode (Free Limits)' : 'Mode Hanya-Baca (Batas Paket Gratis)'}
              </p>
              <p className="text-xs font-medium text-[var(--ink-mid)]">
                {locale === 'en'
                  ? 'Your extra pockets and data are safely preserved in read-only mode. Upgrade to Pro to edit or log in them again.'
                  : 'Pocket berlebih & riwayatmu tetap aman tersimpan dalam mode hanya-baca. Upgrade Pro untuk edit atau mencatat lagi.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="min-h-[44px] shrink-0 rounded-xl bg-[var(--ink)] px-3.5 text-xs font-extrabold text-[var(--primary-foreground)] active:scale-95 transition"
            >
              Upgrade
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[var(--ink)]">
            {locale === 'en' ? 'Your Pockets' : 'Daftar Pocket'}
          </h2>
          {!hasPro && (
            <p className="text-[11px] font-semibold text-[var(--ink-mid)]">
              Free: {activeOwnCount}/3 pockets · 1 Shared
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onOpenRitualGajian && scope !== 'partner' && (
            <button
              type="button"
              onClick={onOpenRitualGajian}
              className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--primary-border)] bg-[var(--primary-soft)] px-3.5 text-xs font-extrabold text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] active:scale-95 transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t.ritualTitle}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="flex min-h-[44px] items-center gap-1 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 text-xs font-extrabold text-[var(--primary-foreground)] shadow-xs active:scale-95 transition"
          >
            <Plus className="h-4 w-4" />
            <span>Pocket</span>
          </button>
        </div>
      </div>

      {scope !== 'partner' && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowTemplates((v) => !v)}
            aria-expanded={showTemplates}
            className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-left text-xs transition hover:border-[var(--primary-border)]"
          >
            <span className="flex min-w-0 items-center gap-2 font-bold text-[var(--foreground)]">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
              <span className="truncate">
                {locale === 'en'
                  ? 'Sinking Fund Templates (Lebaran, Tax, Service...)'
                  : 'Template Target (Lebaran, STNK, Servis...)'}
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--muted-foreground)] transition-transform ${
                showTemplates ? 'rotate-180' : ''
              }`}
            />
          </button>
          {showTemplates && (
            <SinkingFundTemplates
              locale={locale}
              hideAmounts={hideAmounts}
              onSelectTemplate={openTemplateModal}
            />
          )}
        </div>
      )}

      {isEmptyState ? (
        scope === 'partner' ? (
          <div className="rounded-3xl border border-[var(--lavender)]/30 bg-[var(--surface)] px-6 py-10 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--lavender-light)] text-2xl">
              🤝
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[var(--ink)]">
                {locale === 'en'
                  ? 'No partner pockets visible yet'
                  : 'Belum ada pocket pasangan yang terlihat'}
              </p>
              <p className="text-xs font-medium text-[var(--ink-mid)]">
                {locale === 'en'
                  ? 'Shared and Partner-View pockets created by your partner will appear here.'
                  : 'Pocket Bersama & Pasangan Lihat yang dibuat pasangan akan muncul di sini.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--rose-pale)] text-2xl">
              👛
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[var(--ink)]">
                {locale === 'en' ? 'No active pockets yet' : 'Belum ada pocket aktif'}
              </p>
              <p className="text-xs font-medium text-[var(--ink-mid)]">
                {locale === 'en'
                  ? 'Create a Wallet, Monthly Cap, or Savings Goal pocket to organize your money.'
                  : 'Buat pocket Wallet, Limit Bulanan, atau Target Tabungan untuk merapikan keuanganmu.'}
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-5 text-xs font-extrabold text-[var(--primary-foreground)] shadow-xs active:scale-95 transition"
            >
              <Plus className="h-4 w-4" />
              <span>{locale === 'en' ? 'Create First Pocket' : 'Buat Pocket Pertama'}</span>
            </button>
          </div>
        )
      ) : (
        <>
          {personalComputed.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-mid)]">
                {t.personalPockets}
              </h3>
              <div className="space-y-2.5">{personalComputed.map(renderCard)}</div>
            </div>
          )}

          {sharedComputed.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-mid)]">
                {t.sharedPockets}
              </h3>
              <div className="space-y-2.5">{sharedComputed.map(renderCard)}</div>
            </div>
          )}
        </>
      )}

      {/* Add / Edit Pocket Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            editingPocket ? 'Edit Pocket' : locale === 'en' ? 'New Pocket' : 'Buat Pocket Baru'
          }
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] p-5 pb-safe sm:pb-5 space-y-4 border border-[var(--border)] max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[var(--ink)]">
                {editingPocket
                  ? 'Edit Pocket'
                  : locale === 'en'
                    ? 'New Pocket'
                    : 'Buat Pocket Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label={locale === 'en' ? 'Close modal' : 'Tutup modal'}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                locale === 'en' ? 'Pocket name (e.g. Groceries)' : 'Nama pocket (mis. Uang Makan)'
              }
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-sm font-bold text-[var(--foreground)] placeholder:text-[var(--subtle-foreground)] outline-none focus:border-[var(--primary)]"
            />

            <IconStudioPicker
              value={icon}
              color={color}
              onChangeValue={setIcon}
              onChangeColor={setColor}
              previewLabel={name}
              locale={locale}
            />

            <div className="grid grid-cols-3 gap-2">
              {(['wallet', 'budget', 'goal'] as PocketMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleModeChange(m)}
                  className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold capitalize ${
                    mode === m
                      ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)]'
                  }`}
                >
                  {m === 'wallet' ? 'Wallet' : m === 'budget' ? 'Monthly Cap' : 'Savings Goal'}
                </button>
              ))}
            </div>

            {user.couple.coupleId && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  {(['private', 'readonly', 'shared'] as PocketVisibility[]).map((v) => {
                    const isDowngradeBlocked = Boolean(
                      editingPocket &&
                        hasPartnerEntries &&
                        editingPocket.visibility !== 'private' &&
                        ((editingPocket.visibility === 'shared' && v !== 'shared') ||
                          v === 'private'),
                    )
                    const isSoftDowngradeSharedBlocked = Boolean(
                      softDowngrade &&
                        !softDowngrade.canUseShared &&
                        v === 'shared' &&
                        editingPocket?.visibility !== 'shared',
                    )
                    const isDisabled =
                      isNonOwnerEdit || isDowngradeBlocked || isSoftDowngradeSharedBlocked

                    return (
                      <button
                        key={v}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setVisibility(v)}
                        className={`min-h-[44px] rounded-xl border px-1.5 text-xs font-bold disabled:opacity-50 ${
                          visibility === v
                            ? 'border-[var(--lavender)] bg-[var(--lavender-light)] text-[var(--ink)]'
                            : 'border-[var(--border-soft)] bg-[var(--surface)] text-[var(--ink-mid)]'
                        }`}
                      >
                        {isDowngradeBlocked || isSoftDowngradeSharedBlocked ? '🔒 ' : ''}
                        {v === 'private'
                          ? '🔒 Pribadi'
                          : v === 'readonly'
                            ? '👀 Lihat'
                            : '🤝 Bersama'}
                      </button>
                    )
                  })}
                </div>

                {editingPocket && hasPartnerEntries && editingPocket.visibility !== 'private' && (
                  <p className="rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-light)]/70 px-3 py-2 text-[11px] font-semibold text-[var(--warning-ink)]">
                    {locale === 'en'
                      ? '🔒 Cannot switch to Private/Partner-View because your partner has already logged transactions here. Archive this pocket instead to keep past records intact.'
                      : '🔒 Tidak bisa diubah ke Pribadi/Lihat karena pasangan sudah mencatat transaksi di pocket ini. Arsipkan pocket ini jika ingin memisahkan catatan baru.'}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-[var(--ink-mid)]">
                  {locale === 'en' ? 'Initial Balance' : 'Saldo Awal (Rp)'}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={initialRaw}
                  onChange={(e) => setInitialRaw(e.target.value)}
                  placeholder="0"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 text-sm sm:text-xs font-bold text-[var(--ink)]"
                />
              </label>
              {mode !== 'wallet' && (
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-[var(--ink-mid)]">
                    {mode === 'budget'
                      ? locale === 'en'
                        ? 'Monthly Limit'
                        : 'Limit / Bln (Rp)'
                      : locale === 'en'
                        ? 'Goal Target'
                        : 'Target (Rp)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={targetRaw}
                    onChange={(e) => setTargetRaw(e.target.value)}
                    placeholder="1.000.000"
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 text-sm sm:text-xs font-bold text-[var(--ink)]"
                  />
                </label>
              )}
            </div>

            {mode === 'goal' && (
              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-[var(--muted-foreground)]">
                    {t.sinkingTargetDateLabel}
                  </span>
                  <input
                    type="date"
                    value={formTargetDate}
                    onChange={(e) => setFormTargetDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm sm:text-xs font-bold text-[var(--foreground)]"
                  />
                </label>
                {formTargetDate.trim() && (() => {
                  const previewTarget = parseIdr(targetRaw) || 5_000_000
                  const previewBalance = editingPocket
                    ? computePocketMetrics(editingPocket, transactions, monthKey, user.uid).balance
                    : parseIdr(initialRaw)
                  const previewSetAside = computeSinkingMonthlySetAside({
                    targetAmount: previewTarget,
                    currentBalance: previewBalance,
                    targetDate: formTargetDate.trim(),
                  })
                  if (previewSetAside.isGoalReached) {
                    return (
                      <p className="rounded-xl bg-[var(--success-soft)] px-3 py-1.5 text-[11px] font-bold text-[var(--success-ink)]">
                        {t.sinkingGoalReached}
                      </p>
                    )
                  }
                  if (
                    previewSetAside.monthlySetAside !== null &&
                    previewSetAside.monthsRemaining !== null
                  ) {
                    return (
                      <p className="rounded-xl bg-[var(--primary-soft)] px-3 py-1.5 text-[11px] font-bold text-[var(--primary)] tabular-nums">
                        {t.sinkingSetAsidePrefix} {formatIdr(previewSetAside.monthlySetAside, hideAmounts)}
                        {locale === 'en' ? '/mo' : '/bln'} · {previewSetAside.monthsRemaining}{' '}
                        {t.sinkingMonthsLeftSuffix}
                      </p>
                    )
                  }
                  return null
                })()}
              </div>
            )}

            {(mode === 'wallet' || mode === 'goal') && (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <input
                  type="checkbox"
                  checked={formIsLiquidSavings}
                  onChange={(e) => {
                    setFormIsLiquidSavings(e.target.checked)
                    setLiquidTouched(true)
                  }}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span className="text-xs font-bold text-[var(--foreground)]">
                  {locale === 'en'
                    ? 'Count as Liquid / Emergency Savings (Freedom Runway)'
                    : 'Hitung sebagai Dana Darurat / Likuid'}
                </span>
              </label>
            )}

            {/* Color is selected via IconStudioPicker above */}

            <button
              type="submit"
              className="min-h-[48px] w-full rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-sm font-extrabold text-[var(--primary-foreground)]"
            >
              {editingPocket ? t.update : t.save}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
