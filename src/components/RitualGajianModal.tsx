import { useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, CheckCircle2, Lock, Plus, Trash2, X } from 'lucide-react'
import { formatIdr, parseIdr } from '../lib/currency'
import { getLocalDateStr } from '../lib/date'
import {
  buildDefaultPaydayConfig,
  computePaydaySplits,
  sanitizePaydayConfig,
  validatePaydayAllocations,
} from '../lib/financialCraft'
import { COPY } from '../lib/i18n'
import type { ExecutePaydaySplitPayload } from '../services/supabaseDataService'
import type {
  Locale,
  PaydaySplitAllocation,
  Pocket,
  Transaction,
  UserDoc,
} from '../types/models'

export interface RitualGajianModalProps {
  open: boolean
  onClose: () => void
  user: UserDoc
  pockets: Pocket[]
  transactions?: Transaction[]
  locale: Locale
  hideAmounts?: boolean
  lockedPocketIds?: Set<string>
  onExecutePaydaySplit: (payload: ExecutePaydaySplitPayload) => Promise<void> | void
}

const SALARY_CHIPS = [5_000_000, 8_000_000, 10_000_000, 15_000_000]

export default function RitualGajianModal({
  open,
  onClose,
  user,
  pockets,
  transactions = [],
  locale,
  hideAmounts = false,
  lockedPocketIds,
  onExecutePaydaySplit,
}: RitualGajianModalProps) {
  const t = COPY[locale]
  const isEn = locale === 'en'

  const writableActivePockets = useMemo(
    () =>
      pockets.filter(
        (p) => !p.archived && p.writableUids.includes(user.uid) && !lockedPocketIds?.has(p.id),
      ),
    [pockets, user.uid, lockedPocketIds],
  )

  const [salaryRaw, setSalaryRaw] = useState('')
  const [sourcePocketId, setSourcePocketId] = useState('')
  const [date, setDate] = useState(getLocalDateStr())
  const [recordSalaryIncome, setRecordSalaryIncome] = useState(true)
  const [allocations, setAllocations] = useState<PaydaySplitAllocation[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const prevOpenRef = useRef(false)

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current
    prevOpenRef.current = open
    if (!justOpened) return
    const existing = user.settings.paydayConfig
    const resolved = existing
      ? sanitizePaydayConfig(existing, pockets, user.uid, locale, lockedPocketIds)
      : buildDefaultPaydayConfig(pockets, user.uid, locale, lockedPocketIds)

    setSourcePocketId(resolved.sourcePocketId)
    setAllocations(resolved.allocations)
    setDate(getLocalDateStr())
    setRecordSalaryIncome(true)
    setSubmitting(false)
    setErrorMsg(null)

    const lastGaji = transactions.find(
      (tx) =>
        tx.type === 'income' &&
        tx.categoryId === 'gaji' &&
        tx.createdByUid === user.uid &&
        tx.amount > 0,
    )
    setSalaryRaw(lastGaji ? String(lastGaji.amount) : '')
  }, [open, user.uid, user.settings.paydayConfig, pockets, transactions, locale, lockedPocketIds])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const salaryAmount = useMemo(() => parseIdr(salaryRaw), [salaryRaw])
  const validation = useMemo(() => validatePaydayAllocations(allocations), [allocations])

  const splitPreviews = useMemo(() => {
    if (validation.valid) {
      return computePaydaySplits(salaryAmount, allocations)
    }
    return allocations.map((a) => ({
      ...a,
      amount: Math.floor((Math.max(0, salaryAmount) * (Number.isFinite(a.pct) ? a.pct : 0)) / 100),
    }))
  }, [validation.valid, salaryAmount, allocations])

  if (!open) return null

  const hasWritable = writableActivePockets.length > 0
  const canSubmit =
    hasWritable &&
    salaryAmount > 0 &&
    Boolean(sourcePocketId) &&
    validation.valid &&
    !submitting

  function updateAllocation(idx: number, patch: Partial<PaydaySplitAllocation>) {
    setAllocations((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    )
    setErrorMsg(null)
  }

  function handleAddRow() {
    if (allocations.length >= 8) return
    const fallbackPocketId = sourcePocketId || writableActivePockets[0]?.id || ''
    setAllocations((prev) => [
      ...prev,
      {
        id: `slot-${Date.now()}-${prev.length}`,
        label: isEn ? `Bucket ${prev.length + 1}` : `Pos ${prev.length + 1}`,
        pct: 0,
        pocketId: fallbackPocketId,
      },
    ])
  }

  function handleRemoveRow(idx: number) {
    if (allocations.length <= 1) return
    setAllocations((prev) => prev.filter((_, i) => i !== idx))
  }

  async function handleSubmit() {
    if (!canSubmit) return
    setSubmitting(true)
    setErrorMsg(null)
    try {
      await onExecutePaydaySplit({
        salaryAmount,
        sourcePocketId,
        date,
        recordSalaryIncome,
        allocations: allocations.map((a) => ({
          ...a,
          label: a.label.trim() || 'Split',
          pct: Math.round(a.pct),
        })),
      })
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.ritualTitle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--cream)] px-4 sm:px-5 pt-3 sm:pt-4 pb-safe sm:pb-5 shadow-[var(--shadow-elevated)] border border-[var(--border)] max-h-[92vh] overflow-y-auto space-y-3.5"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-[var(--muted-foreground)]/30 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-soft)] border border-[var(--primary-border)] text-[var(--primary)]">
              <Banknote className="h-5 w-5" strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black text-[var(--foreground)] tracking-tight">
                {t.ritualTitle}
              </h2>
              <p className="text-xs font-medium text-[var(--muted-foreground)]">
                {t.ritualSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!hasWritable && (
          <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--warning-soft)] px-3 py-2.5 text-xs font-bold text-[var(--warning-ink)]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isEn
                ? 'No writable active pocket available. Unlock or create a pocket first.'
                : 'Tidak ada pocket aktif yang bisa ditulis. Aktifkan atau buat pocket terlebih dahulu.'}
            </span>
          </div>
        )}

        {/* Salary Input */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2.5">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[var(--muted-foreground)]">
              {t.ritualSalaryLabel}
            </span>
            <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--cream)] px-3">
              <span className="text-sm font-extrabold text-[var(--muted-foreground)]">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                value={salaryAmount > 0 ? salaryAmount.toLocaleString('id-ID') : ''}
                onChange={(e) => setSalaryRaw(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="10.000.000"
                className="min-h-[44px] w-full bg-transparent text-right text-xl font-black text-[var(--foreground)] outline-none tabular-nums placeholder:text-[var(--subtle-foreground)]"
              />
            </div>
          </label>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {SALARY_CHIPS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setSalaryRaw(String(amt))}
                className={`min-h-[44px] shrink-0 rounded-full border px-3 text-xs font-bold transition tabular-nums ${
                  salaryAmount === amt
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--cream)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {amt / 1_000_000}jt
              </button>
            ))}
          </div>
        </div>

        {/* Source Pocket & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs font-bold text-[var(--muted-foreground)]">
              {t.ritualSourcePocketLabel}
            </span>
            <select
              value={sourcePocketId}
              disabled={!hasWritable}
              onChange={(e) => setSourcePocketId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--foreground)] disabled:opacity-60"
            >
              {!hasWritable && (
                <option value="">{isEn ? 'No active pocket' : 'Tidak ada pocket aktif'}</option>
              )}
              {writableActivePockets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.icon} {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[var(--muted-foreground)]">
              {isEn ? 'Date' : 'Tanggal'}
            </span>
            <input
              type="date"
              value={date}
              max={getLocalDateStr()}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--foreground)]"
            />
          </label>
        </div>

        {/* Record Income Toggle */}
        <div className="flex min-h-[44px] items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2">
          <span className="text-xs font-bold text-[var(--foreground)]">
            {t.ritualRecordIncomeLabel}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={recordSalaryIncome}
            aria-label={t.ritualRecordIncomeLabel}
            onClick={() => setRecordSalaryIncome((v) => !v)}
            className="flex min-h-[44px] min-w-[44px] items-center justify-end pl-2"
          >
            <span
              className={`block h-6 w-11 rounded-full p-0.5 transition ${
                recordSalaryIncome ? 'bg-[var(--primary)]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-[var(--surface)] shadow-xs transition-transform ${
                  recordSalaryIncome ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Allocations Split Table */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[var(--foreground)]">
              {t.ritualSplitHeading}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                validation.valid
                  ? 'bg-[var(--success-soft)] text-[var(--success-ink)]'
                  : 'bg-[var(--destructive-soft)] text-[var(--destructive-ink)]'
              }`}
            >
              {validation.valid && <CheckCircle2 className="h-3 w-3" />}
              <span>
                {t.ritualTotalPctLabel}: {validation.totalPct}%
              </span>
            </span>
          </div>

          <div className="space-y-2">
            {splitPreviews.map((row, idx) => {
              const staysInSource = row.pocketId === sourcePocketId
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--cream)] p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.label}
                      maxLength={32}
                      onChange={(e) => updateAllocation(idx, { label: e.target.value })}
                      aria-label={isEn ? 'Allocation label' : 'Label alokasi'}
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--foreground)]"
                    />
                    <div className="flex min-h-[44px] w-20 shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={String(row.pct)}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '')
                          const val = raw === '' ? 0 : Math.min(100, Number(raw))
                          updateAllocation(idx, { pct: val })
                        }}
                        aria-label={isEn ? 'Percentage' : 'Persentase'}
                        className="min-h-[44px] w-full bg-transparent text-right text-xs font-extrabold text-[var(--foreground)] outline-none tabular-nums"
                      />
                      <span className="ml-0.5 text-xs font-bold text-[var(--muted-foreground)]">
                        %
                      </span>
                    </div>
                    {allocations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        aria-label={isEn ? 'Remove split row' : 'Hapus baris'}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--destructive)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={row.pocketId}
                      disabled={!hasWritable}
                      onChange={(e) => updateAllocation(idx, { pocketId: e.target.value })}
                      aria-label={isEn ? 'Target pocket' : 'Pocket tujuan'}
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--foreground)] disabled:opacity-60"
                    >
                      {!row.pocketId && (
                        <option value="">
                          {isEn ? 'Select pocket...' : 'Pilih pocket...'}
                        </option>
                      )}
                      {writableActivePockets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.icon} {p.name}
                        </option>
                      ))}
                    </select>

                    <div className="shrink-0 text-right">
                      <p className="text-xs font-extrabold text-[var(--foreground)] tabular-nums">
                        {formatIdr(row.amount, hideAmounts)}
                      </p>
                      {staysInSource && row.amount > 0 && (
                        <p className="text-[10px] font-medium text-[var(--subtle-foreground)]">
                          {isEn ? 'Stays in source' : 'Tetap di sumber'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {allocations.length < 8 && (
            <button
              type="button"
              onClick={handleAddRow}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--cream)] px-3 text-xs font-bold text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Add Split Row' : 'Tambah Baris Alokasi'}</span>
            </button>
          )}

          {!validation.valid && (
            <p className="rounded-xl bg-[var(--destructive-soft)] px-3 py-2 text-xs font-bold text-[var(--destructive-ink)]">
              {t.ritualPctError}
            </p>
          )}
        </div>

        {errorMsg && (
          <p className="rounded-xl bg-[var(--destructive-soft)] px-3 py-2 text-xs font-bold text-[var(--destructive-ink)]">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleSubmit}
          className="min-h-[48px] w-full rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] shadow-[var(--shadow-card)] active:scale-99 transition disabled:opacity-45"
        >
          {submitting
            ? isEn
              ? 'Processing...'
              : 'Memproses...'
            : t.ritualExecuteCta}
        </button>
      </div>
    </div>
  )
}
