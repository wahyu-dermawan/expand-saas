import { useEffect, useMemo, useRef, useState } from 'react'
import { Calculator, Delete, Lock, RotateCcw, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { evaluateMathExpr, formatIdr } from '../lib/currency'
import { getLocalDateStr } from '../lib/date'
import {
  COPY,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  getCategoryLabel,
} from '../lib/i18n'
import { sortCategoriesByUsage } from '../lib/iconRegistry'
import type {
  Category,
  Locale,
  Pocket,
  ReflectionTag,
  Transaction,
  TransactionType,
} from '../types/models'
import EntityIcon from './EntityIcon'

export interface QuickLogPayload {
  type: TransactionType
  amount: number
  pocketId: string
  toPocketId?: string
  categoryId: string
  note: string
  date: string
  reflectionTag?: ReflectionTag | null
}

interface QuickLogSheetProps {
  open: boolean
  editingTx?: Transaction | null
  currentUid: string
  userDisplayName: string
  customCategories?: Category[]
  onClose: () => void
  onSubmit: (payload: QuickLogPayload) => void
  writablePockets: Pocket[]
  allVisiblePockets: Pocket[]
  defaultPocketId: string
  locale: Locale
  lockedPocketIds?: Set<string>
  recentTransactions?: Transaction[]
}

type SheetTab = 'expense' | 'income' | 'transfer'

const QUICK_CHIPS = [10_000, 25_000, 50_000, 100_000]

const TAB_ACCENT: Record<
  SheetTab,
  { hex: string; inkText: string; pillBg: string; border: string; btnClass: string }
> = {
  expense: {
    hex: 'var(--destructive)',
    inkText: 'var(--destructive-ink)',
    pillBg: 'var(--destructive-soft)',
    border: 'var(--border-strong)',
    btnClass: 'bg-[var(--primary)] hover:bg-[var(--primary-hover)]',
  },
  income: {
    hex: 'var(--success)',
    inkText: 'var(--success-ink)',
    pillBg: 'var(--success-soft)',
    border: 'var(--border-strong)',
    btnClass: 'bg-[var(--primary)] hover:bg-[var(--primary-hover)]',
  },
  transfer: {
    hex: 'var(--info)',
    inkText: 'var(--info-ink)',
    pillBg: 'var(--info-soft)',
    border: 'var(--border-strong)',
    btnClass: 'bg-[var(--primary)] hover:bg-[var(--primary-hover)]',
  },
}

function useIsDesktopPointer(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(pointer: fine) and (min-width: 640px)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(pointer: fine) and (min-width: 640px)')
    const onChange = () => setIsDesktop(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return isDesktop
}

export default function QuickLogSheet({
  open,
  editingTx = null,
  currentUid,
  userDisplayName,
  customCategories = [],
  onClose,
  onSubmit,
  writablePockets,
  allVisiblePockets,
  defaultPocketId,
  locale,
  lockedPocketIds,
  recentTransactions = [],
}: QuickLogSheetProps) {
  const t = COPY[locale]
  const isDesktop = useIsDesktopPointer()
  const amountInputRef = useRef<HTMLInputElement>(null)
  const prevOpenRef = useRef(false)
  const prevEditIdRef = useRef<string | null>(null)

  const [tab, setTab] = useState<SheetTab>('expense')
  const [isRefund, setIsRefund] = useState(false)
  const [expr, setExpr] = useState<string>('')
  const [pocketId, setPocketId] = useState<string>(defaultPocketId)
  const [toPocketId, setToPocketId] = useState<string>('')
  const [categoryId, setCategoryId] = useState<string>(EXPENSE_CATEGORIES[0].id)
  const [note, setNote] = useState<string>('')
  const [date, setDate] = useState<string>(getLocalDateStr())
  const [reflectionTag, setReflectionTag] = useState<ReflectionTag | null>(null)
  const [showReflection, setShowReflection] = useState(false)
  const [showKeypad, setShowKeypad] = useState<boolean>(!isDesktop)

  const isEditing = Boolean(editingTx)
  const isEditingTransfer = editingTx?.type === 'transfer'
  const isPartnerCreated = Boolean(editingTx && editingTx.createdByUid !== currentUid)
  const isLockedEdit = Boolean(editingTx && lockedPocketIds?.has(editingTx.pocketId))

  const unlockedWritable = useMemo(
    () => writablePockets.filter((p) => !lockedPocketIds?.has(p.id)),
    [writablePockets, lockedPocketIds],
  )
  const hasNoWritablePocket = !isEditing && unlockedWritable.length === 0
  const saveBlocked = isLockedEdit || hasNoWritablePocket || Boolean(lockedPocketIds?.has(pocketId))

  // Reset keypad visibility when crossing desktop/mobile boundary or opening sheet
  useEffect(() => {
    if (!open) return
    setShowKeypad(!isDesktop)
  }, [open, isDesktop])

  // Populate initial state only when sheet opens or editing target changes
  useEffect(() => {
    if (!open) {
      prevOpenRef.current = false
      prevEditIdRef.current = null
      return
    }

    const currentEditId = editingTx?.id ?? null
    const isOpeningEdge = !prevOpenRef.current
    const isEditTargetChanged = currentEditId !== prevEditIdRef.current
    if (!isOpeningEdge && !isEditTargetChanged) return

    prevOpenRef.current = true
    prevEditIdRef.current = currentEditId

    if (editingTx) {
      const nextTab: SheetTab =
        editingTx.type === 'transfer'
          ? 'transfer'
          : editingTx.type === 'income' || editingTx.type === 'refund'
            ? 'income'
            : 'expense'
      setTab(nextTab)
      setIsRefund(editingTx.type === 'refund')
      setExpr(String(editingTx.amount))
      setPocketId(editingTx.pocketId)
      setToPocketId('')
      setCategoryId(
        editingTx.categoryId ||
          (nextTab === 'income' ? INCOME_CATEGORIES[0].id : EXPENSE_CATEGORIES[0].id),
      )
      setNote(editingTx.note || '')
      setDate(editingTx.date || getLocalDateStr())
      setReflectionTag(editingTx.type === 'expense' ? (editingTx.reflectionTag ?? null) : null)
    } else {
      setTab('expense')
      setIsRefund(false)
      setExpr('')
      setNote('')
      setDate(getLocalDateStr())
      setReflectionTag(null)
      setCategoryId(EXPENSE_CATEGORIES[0].id)
      const validFrom =
        unlockedWritable.find((p) => p.id === defaultPocketId)?.id || unlockedWritable[0]?.id || ''
      setPocketId(validFrom)
      const fallbackTo =
        allVisiblePockets.find((p) => p.id !== validFrom && !lockedPocketIds?.has(p.id))?.id || ''
      setToPocketId(fallbackTo)
    }
  }, [open, editingTx, defaultPocketId, unlockedWritable, allVisiblePockets, lockedPocketIds])

  // Reconcile pocket selections if pockets/locks change while open in Create mode,
  // without wiping user-entered amount, note, category, tab, or date.
  useEffect(() => {
    if (!open || isEditing) return

    const isFromValid = Boolean(pocketId) && unlockedWritable.some((p) => p.id === pocketId)
    const nextFrom = isFromValid
      ? pocketId
      : unlockedWritable.find((p) => p.id === defaultPocketId)?.id || unlockedWritable[0]?.id || ''

    if (nextFrom !== pocketId) {
      setPocketId(nextFrom)
    }

    const isToValid =
      Boolean(toPocketId) &&
      toPocketId !== nextFrom &&
      allVisiblePockets.some((p) => p.id === toPocketId) &&
      !lockedPocketIds?.has(toPocketId)

    if (!isToValid) {
      const nextTo =
        allVisiblePockets.find((p) => p.id !== nextFrom && !lockedPocketIds?.has(p.id))?.id || ''
      if (nextTo !== toPocketId) {
        setToPocketId(nextTo)
      }
    }
  }, [open, isEditing, pocketId, toPocketId, defaultPocketId, unlockedWritable, allVisiblePockets, lockedPocketIds])

  // Auto-focus desktop amount input when opened and keypad is collapsed
  useEffect(() => {
    if (!open || !isDesktop || showKeypad) return
    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus()
      amountInputRef.current?.select()
    }, 30)
    return () => window.clearTimeout(timer)
  }, [open, isDesktop, showKeypad])

  const activeCategories = useMemo(() => {
    const base = tab === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
    const combined =
      tab !== 'expense' || customCategories.length === 0
        ? base
        : [
            ...base.filter((c) => c.id !== 'lainnya'),
            ...customCategories,
            ...base.filter((c) => c.id === 'lainnya'),
          ]
    return sortCategoriesByUsage(combined, recentTransactions)
  }, [tab, customCategories, recentTransactions])

  function handleTabChange(nextTab: SheetTab) {
    if (isEditingTransfer && nextTab !== 'transfer') return
    if (isEditing && !isEditingTransfer && nextTab === 'transfer') return
    setTab(nextTab)
    if (nextTab !== 'income') setIsRefund(false)
    if (nextTab !== 'expense') setReflectionTag(null)
    if (nextTab === 'income') {
      if (!INCOME_CATEGORIES.some((c) => c.id === categoryId)) {
        setCategoryId(INCOME_CATEGORIES[0].id)
      }
    } else if (nextTab === 'expense') {
      const hasExp =
        EXPENSE_CATEGORIES.some((c) => c.id === categoryId) ||
        customCategories.some((c) => c.id === categoryId)
      if (!hasExp) {
        setCategoryId(EXPENSE_CATEGORIES[0].id)
      }
    }
  }

  const evaluatedAmount = useMemo(() => evaluateMathExpr(expr), [expr])
  const hasMathOp = /[+-]/.test(expr.slice(1))
  const accent = TAB_ACCENT[tab]

  const sourcePocket = useMemo(
    () => writablePockets.find((p) => p.id === pocketId) || allVisiblePockets.find((p) => p.id === pocketId),
    [writablePockets, allVisiblePockets, pocketId],
  )
  const destPocket = useMemo(
    () => allVisiblePockets.find((p) => p.id === toPocketId),
    [allVisiblePockets, toPocketId],
  )
  const showCrossPrivacyHint =
    !isEditing &&
    tab === 'transfer' &&
    sourcePocket?.visibility === 'private' &&
    Boolean(destPocket && destPocket.visibility !== 'private')

  // Escape closes modal
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  function handleDesktopAmountChange(raw: string) {
    // Allow digits, dots (thousand separators), +, -, spaces
    const sanitized = raw.replace(/[^0-9.+\-\s]/g, '')
    setExpr(sanitized)
  }

  function pressKey(k: string) {
    if (k === 'C') {
      setExpr('')
      return
    }
    if (k === 'BACK') {
      setExpr((prev) => prev.slice(0, -1))
      return
    }
    if (k === '+' || k === '-') {
      setExpr((prev) => {
        if (!prev) return prev
        return /[+-]$/.test(prev) ? prev.slice(0, -1) + k : prev + k
      })
      return
    }
    if (k === '000') {
      setExpr((prev) => {
        if (!prev || /[+-]$/.test(prev)) return prev
        return prev.length < 16 ? prev + '000' : prev
      })
      return
    }
    setExpr((prev) => (prev.length < 18 ? prev + k : prev))
  }

  function addChip(val: number) {
    const next = evaluatedAmount + val
    setExpr(String(next))
  }

  function handleFromPocketChange(nextFrom: string) {
    setPocketId(nextFrom)
    if (!isEditing && nextFrom === toPocketId) {
      const nextTo =
        allVisiblePockets.find((p) => p.id !== nextFrom && !lockedPocketIds?.has(p.id))?.id || ''
      setToPocketId(nextTo)
    }
  }

  function handleSave() {
    if (isLockedEdit || lockedPocketIds?.has(pocketId)) {
      toast.error(
        locale === 'en'
          ? 'This pocket is read-only — upgrade to Pro to edit'
          : 'Pocket ini hanya-baca — upgrade Pro untuk mengubah',
      )
      return
    }
    if (evaluatedAmount <= 0) {
      toast.error(locale === 'en' ? 'Enter an amount' : 'Masukkan nominal terlebih dahulu')
      return
    }
    if (!pocketId) {
      toast.error(locale === 'en' ? 'Select a pocket' : 'Pilih pocket terlebih dahulu')
      return
    }
    if (tab === 'transfer' && !isEditing) {
      if (!toPocketId || toPocketId === pocketId) {
        toast.error(
          locale === 'en' ? 'Choose a different destination pocket' : 'Pilih pocket tujuan yang berbeda',
        )
        return
      }
      if (lockedPocketIds?.has(toPocketId)) {
        toast.error(
          locale === 'en'
            ? 'Destination pocket is read-only'
            : 'Pocket tujuan dalam mode hanya-baca',
        )
        return
      }
    }

    const finalType: TransactionType =
      tab === 'transfer' ? 'transfer' : tab === 'income' ? (isRefund ? 'refund' : 'income') : 'expense'

    onSubmit({
      type: finalType,
      amount: evaluatedAmount,
      pocketId,
      toPocketId: tab === 'transfer' && !isEditing ? toPocketId : undefined,
      categoryId: tab === 'transfer' ? 'lainnya' : categoryId,
      note: note.trim(),
      date,
      reflectionTag: isPartnerCreated ? undefined : finalType === 'expense' ? reflectionTag : null,
    })
    onClose()
  }

  const tabs: { id: SheetTab; label: string; disabled?: boolean }[] = [
    { id: 'expense', label: t.expense, disabled: isEditingTransfer },
    { id: 'income', label: t.income, disabled: isEditingTransfer },
    { id: 'transfer', label: t.transfer, disabled: isEditing && !isEditingTransfer },
  ]

  const submitLabel = isEditing ? t.update : t.save

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? t.editTitle : t.quickLogTitle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] px-4 sm:px-5 pt-3 sm:pt-4 pb-safe sm:pb-5 shadow-2xl border border-[var(--border)] max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[var(--ink-mid)]/30 sm:hidden" />

        {/* Header title when editing */}
        {isEditing && (
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-mid)]">
              {t.editTitle}
            </span>
          </div>
        )}

        {/* Read-only soft-downgrade notice */}
        {(isLockedEdit || hasNoWritablePocket) && (
          <div className="mb-3 flex items-center gap-2 rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold-light)]/70 px-3 py-2.5 text-xs font-bold text-[var(--warning-ink)]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isLockedEdit
                ? locale === 'en'
                  ? 'This transaction belongs to a read-only pocket on Free. Upgrade to Pro to edit.'
                  : 'Transaksi ini berada di pocket hanya-baca (paket Gratis). Upgrade Pro untuk mengedit.'
                : locale === 'en'
                  ? 'All writable pockets are currently read-only. Upgrade to Pro or archive excess pockets.'
                  : 'Semua pocket aktif sedang hanya-baca. Upgrade Pro atau arsipkan pocket berlebih.'}
            </span>
          </div>
        )}

        {/* Header + Type Switch */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex flex-1 gap-1 rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
            {tabs.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => handleTabChange(item.id)}
                  style={active ? { color: TAB_ACCENT[item.id].inkText } : undefined}
                  className={`min-h-[44px] flex-1 rounded-lg px-2 text-xs font-bold transition disabled:opacity-35 ${
                    active
                      ? 'bg-[var(--surface)] shadow-2xs'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Amount Area: Clean Desktop Text Input vs. Mobile Readout */}
        {!showKeypad ? (
          <div className="mb-2.5 rounded-2xl bg-[var(--surface)] px-4 py-3 border border-[var(--border-strong)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary-soft)] transition">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[var(--muted-foreground)]">Rp</span>
              <input
                ref={amountInputRef}
                type="text"
                inputMode="text"
                value={expr}
                onChange={(e) => handleDesktopAmountChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSave()
                  }
                }}
                placeholder={t.amountPlaceholder}
                className="w-full bg-transparent text-right text-2xl font-extrabold tracking-tight text-[var(--foreground)] outline-none focus-visible:outline-none placeholder:text-sm placeholder:font-medium placeholder:text-[var(--subtle-foreground)] tabular-nums"
              />
              <button
                type="button"
                onClick={() => setShowKeypad(true)}
                title={locale === 'en' ? 'Open keypad' : 'Buka kalkulator'}
                aria-label={locale === 'en' ? 'Open keypad' : 'Buka kalkulator'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                <Calculator className="h-4 w-4" />
              </button>
            </div>
            {(hasMathOp || (expr && !/^\d+$/.test(expr))) && (
              <div className="mt-1 text-right text-xs font-bold tabular-nums" style={{ color: accent.inkText }}>
                = {formatIdr(evaluatedAmount)}
              </div>
            )}
          </div>
        ) : (
          <div className="mb-2.5 rounded-2xl bg-[var(--surface)] px-4 py-3 border border-[var(--border-strong)] flex items-center justify-between gap-2">
            {isDesktop ? (
              <button
                type="button"
                onClick={() => setShowKeypad(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--canvas)] px-3 text-xs font-bold text-[var(--ink-mid)] hover:text-[var(--ink)]"
              >
                Keyboard
              </button>
            ) : (
              <span />
            )}
            <div className="text-right">
              {hasMathOp && (
                <div className="text-xs font-medium text-[var(--ink-mid)] font-mono">{expr}</div>
              )}
              <div className="text-2xl font-extrabold tracking-tight text-[var(--ink)] tabular-nums">
                {formatIdr(evaluatedAmount)}
              </div>
            </div>
          </div>
        )}

        {/* Quick-Amount Chips (Calm Neutral -> Primary Hover) */}
        <div className="mb-3 flex gap-1.5 overflow-x-auto no-scrollbar">
          {QUICK_CHIPS.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => addChip(amt)}
              className="min-h-[40px] shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--foreground)] hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)] active:scale-95 transition"
            >
              +{amt / 1000}rb
            </button>
          ))}
        </div>

        {/* Refund / Cashback Toggle (only on Pemasukan) */}
        {tab === 'income' && (
          <div className="mb-3 flex min-h-[44px] items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 py-1.5">
            <div className="flex items-center gap-2">
              <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[var(--sage)]" />
              <div>
                <p className="text-xs font-extrabold text-[var(--ink)]">{t.refundToggle}</p>
                <p className="text-[11px] font-medium text-[var(--ink-mid)]">{t.refundHint}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isRefund}
              aria-label={t.refundToggle}
              onClick={() => setIsRefund((v) => !v)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-end pl-2"
            >
              <span
                style={isRefund ? { backgroundColor: 'var(--success)' } : undefined}
                className={`block h-6 w-11 rounded-full p-0.5 transition ${
                  isRefund ? '' : 'bg-[var(--ink-mid)]/35'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-[var(--surface)] shadow-xs transition-transform ${
                    isRefund ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>
        )}

        {/* Pocket Selection */}
        {!isEditingTransfer && (
          <div className={`mb-3 grid gap-2 ${tab === 'transfer' && !isEditing ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[var(--ink-mid)]">
                {tab === 'transfer' ? t.fromPocket : 'Pocket'}
              </span>
              <select
                value={pocketId}
                disabled={isPartnerCreated || isLockedEdit || hasNoWritablePocket}
                onChange={(e) => handleFromPocketChange(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm sm:text-xs font-bold text-[var(--foreground)] disabled:opacity-60"
              >
                {hasNoWritablePocket && (
                  <option value="">
                    {locale === 'en' ? 'No unlocked pocket' : 'Tidak ada pocket aktif'}
                  </option>
                )}
                {(isPartnerCreated || isLockedEdit ? allVisiblePockets : writablePockets).map((p) => {
                  const locked = Boolean(lockedPocketIds?.has(p.id))
                  return (
                    <option key={p.id} value={p.id} disabled={locked && !isLockedEdit}>
                      {locked
                        ? `🔒 ${p.icon} ${p.name} (${locale === 'en' ? 'Read-only' : 'Terkunci'})`
                        : `${p.icon} ${p.name}`}
                    </option>
                  )
                })}
              </select>
            </label>

            {tab === 'transfer' && !isEditing && (
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[var(--ink-mid)]">{t.toPocket}</span>
                <select
                  value={toPocketId}
                  disabled={hasNoWritablePocket}
                  onChange={(e) => setToPocketId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm sm:text-xs font-bold text-[var(--foreground)] disabled:opacity-60"
                >
                  {!toPocketId && (
                    <option value="">
                      {locale === 'en' ? 'No destination pocket' : 'Tidak ada pocket tujuan'}
                    </option>
                  )}
                  {allVisiblePockets
                    .filter((p) => p.id !== pocketId)
                    .map((p) => {
                      const locked = Boolean(lockedPocketIds?.has(p.id))
                      return (
                        <option key={p.id} value={p.id} disabled={locked}>
                          {locked
                            ? `🔒 ${p.icon} ${p.name} (${locale === 'en' ? 'Read-only' : 'Terkunci'})`
                            : `${p.icon} ${p.name}`}
                        </option>
                      )
                    })}
                </select>
              </label>
            )}
          </div>
        )}

        {/* Cross-Privacy Transfer Hint (Private -> Shared/Readonly) */}
        {showCrossPrivacyHint && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-[var(--lavender-light)]/70 border border-[var(--lavender)]/30 px-3 py-2 text-[11px] font-bold text-[var(--ink)]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--info-ink)]" />
            <span>
              {t.transferPrivacyHint} {userDisplayName}&quot;
            </span>
          </div>
        )}

        {/* Separate Categories for Expense vs. Income */}
        {tab !== 'transfer' && (
          <div className="mb-3 flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {activeCategories.map((cat) => {
              const active = categoryId === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={`flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-hover)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <EntityIcon
                    value={cat.emoji}
                    color={active ? 'var(--primary-hover)' : cat.color}
                    size="xs"
                    variant="plain"
                  />
                  <span>{getCategoryLabel(cat, locale)}</span>
                </button>
              )
            })}
          </div>
        )}

        {/* Note & Local WIB Date */}
        <div className="mb-3 flex gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !showKeypad) {
                e.preventDefault()
                handleSave()
              }
            }}
            placeholder={t.notePlaceholder}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 text-sm sm:text-xs font-semibold text-[var(--ink)] placeholder:text-[var(--ink-mid)]/65"
          />
          <input
            type="date"
            value={date}
            max={getLocalDateStr()}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[44px] w-[132px] shrink-0 rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-2.5 text-sm sm:text-xs font-semibold text-[var(--ink)]"
          />
        </div>

        {/* Optional 1-Tap Reflection Tag (Collapsed by default for <5s logging) */}
        {tab === 'expense' && !isPartnerCreated && (
          <div className="mb-3">
            {!showReflection && !reflectionTag ? (
              <button
                type="button"
                onClick={() => setShowReflection(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-bold text-[var(--muted-foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition"
              >
                <span>+ {locale === 'en' ? 'Add reflection tag (optional)' : 'Tambah refleksi (opsional)'}</span>
              </button>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
                    {t.reflectionLabel}
                  </p>
                  {!reflectionTag && (
                    <button
                      type="button"
                      onClick={() => setShowReflection(false)}
                      className="text-[11px] font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    >
                      {locale === 'en' ? 'Hide' : 'Sembunyikan'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {
                        id: 'puas',
                        label: t.reflectionPuas,
                        activeClass:
                          'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success-ink)]',
                      },
                      {
                        id: 'biasa',
                        label: t.reflectionBiasa,
                        activeClass:
                          'border-[var(--border-strong)] bg-[var(--muted)] text-[var(--foreground)]',
                      },
                      {
                        id: 'impulsif',
                        label: t.reflectionImpulsif,
                        activeClass:
                          'border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning-ink)]',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = reflectionTag === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setReflectionTag((prev) => (prev === opt.id ? null : opt.id))}
                        className={`min-h-[40px] rounded-xl border px-2 text-xs font-bold transition ${
                          active
                            ? opt.activeClass
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Desktop Submit Button vs. Mobile 000 Calculator Keypad */}
        {!showKeypad ? (
          <button
            type="button"
            disabled={saveBlocked}
            onClick={handleSave}
            className={`min-h-[48px] w-full rounded-2xl ${accent.btnClass} text-sm font-extrabold text-[var(--primary-foreground)] shadow-sm active:scale-99 transition disabled:opacity-45`}
          >
            {submitLabel}
          </button>
        ) : (
          <div className="mb-1 grid grid-cols-4 gap-1.5">
            {['1', '2', '3', '+'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pressKey(k)}
                className="h-11 rounded-xl bg-[var(--surface)] border border-[var(--border-soft)] text-base font-bold text-[var(--ink)] active:scale-95 transition"
              >
                {k}
              </button>
            ))}
            {['4', '5', '6', '-'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pressKey(k)}
                className="h-11 rounded-xl bg-[var(--surface)] border border-[var(--border-soft)] text-base font-bold text-[var(--ink)] active:scale-95 transition"
              >
                {k}
              </button>
            ))}
            {['7', '8', '9', 'C'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pressKey(k)}
                className={`h-11 rounded-xl border border-[var(--border-soft)] text-base font-bold active:scale-95 transition ${
                  k === 'C' ? 'bg-[var(--rose-pale)] text-[var(--rose)]' : 'bg-[var(--surface)] text-[var(--ink)]'
                }`}
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={() => pressKey('000')}
              className="h-11 rounded-xl bg-[var(--gold-light)] border border-[var(--border-strong)]/30 text-sm font-extrabold text-[var(--warning-ink)] active:scale-95 transition"
            >
              000
            </button>
            <button
              type="button"
              onClick={() => pressKey('0')}
              className="h-11 rounded-xl bg-[var(--surface)] border border-[var(--border-soft)] text-base font-bold text-[var(--ink)] active:scale-95 transition"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => pressKey('BACK')}
              aria-label="Backspace"
              className="flex h-11 items-center justify-center rounded-xl bg-[var(--surface)] border border-[var(--border-soft)] text-[var(--ink-mid)] active:scale-95 transition"
            >
              <Delete className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={saveBlocked}
              onClick={handleSave}
              className={`h-11 rounded-xl ${accent.btnClass} text-xs font-extrabold text-[var(--primary-foreground)] shadow-sm active:scale-95 transition disabled:opacity-45`}
            >
              {submitLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
