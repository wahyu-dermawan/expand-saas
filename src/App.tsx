import { useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { Wallet } from 'lucide-react'
import toast, { Toaster } from 'react-hot-toast'
import AuthScreen from './components/AuthScreen'
import BottomNav, { type NavTab } from './components/BottomNav'
import LandingPage from './components/LandingPage'
import OnboardingModal from './components/OnboardingModal'
import QuickLogSheet, { type QuickLogPayload } from './components/QuickLogSheet'
import RenewalBanner from './components/RenewalBanner'
import RitualGajianModal from './components/RitualGajianModal'
import TopBar from './components/TopBar'
import { canCreatePocket, computeSoftDowngrade, isProActive, TIER_LIMITS } from './services/billingService'
import { DEMO_POCKETS, DEMO_TRANSACTIONS, DEMO_USER } from './data/demoData'
import { getMonthKey, getPaydayCycleKey } from './lib/date'
import { auth, isFirebaseConfigured } from './lib/firebase'
import { computePaydaySplits, validatePaydayAllocations } from './lib/financialCraft'
import { COPY } from './lib/i18n'
import { filterPocketsByScope } from './lib/pocketMath'
import BerandaPage from './pages/BerandaPage'
import PocketPage from './pages/PocketPage'
import ProfilPage from './pages/ProfilPage'
import RingkasanPage from './pages/RingkasanPage'
import { ensureUserBootstrap, logout } from './services/authService'
import {
  addTransactionInDb,
  archivePocketInDb,
  createCategoryInDb,
  createPocketInDb,
  deleteCategoryInDb,
  deleteTransactionInDb,
  executePaydaySplitInDb,
  normalizeUserDoc,
  subscribeCategories,
  subscribePaydayConfig,
  subscribePockets,
  subscribeTransactions,
  subscribeUserDoc,
  subscribeUserReflections,
  updatePocketInDb,
  updateTransactionInDb,
  updateUserHideAmountsInDb,
  updateUserLocaleInDb,
  type ExecutePaydaySplitPayload,
  type PocketEditableFields,
} from './services/firestoreService'
import type {
  Category,
  CoupleScope,
  Locale,
  PaydayConfig,
  Pocket,
  ReflectionTag,
  Transaction,
  UserDoc,
} from './types/models'

export default function App() {
  const now = new Date()

  // Firebase Auth state (undefined = resolving; null = signed out; User = signed in)
  const [fbUser, setFbUser] = useState<User | null | undefined>(
    isFirebaseConfigured ? undefined : null,
  )
  const [authLocale, setAuthLocale] = useState<Locale>('id')
  const [authView, setAuthView] = useState<'landing' | 'login' | 'register'>('landing')
  const [onboardingOpen, setOnboardingOpen] = useState(false)

  // Live or demo workspace state
  const [user, setUser] = useState<UserDoc>(DEMO_USER)
  const [paydayConfig, setPaydayConfig] = useState<PaydayConfig | null>(null)
  const [reflectionMap, setReflectionMap] = useState<Record<string, ReflectionTag>>({})
  const [pockets, setPockets] = useState<Pocket[]>(isFirebaseConfigured ? [] : DEMO_POCKETS)
  const [transactions, setTransactions] = useState<Transaction[]>(
    isFirebaseConfigured ? [] : DEMO_TRANSACTIONS,
  )
  const [customCategories, setCustomCategories] = useState<Category[]>([])

  const [tab, setTab] = useState<NavTab>('beranda')
  const [scope, setScope] = useState<CoupleScope>('self')
  const [viewYear, setViewYear] = useState(now.getFullYear())
  const [viewMonth, setViewMonth] = useState(now.getMonth())
  const [quickLogOpen, setQuickLogOpen] = useState(false)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [showRitualGajian, setShowRitualGajian] = useState(false)

  // Listen to Firebase Auth when configured
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return
    let cancelled = false
    let authSeq = 0
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      const seq = ++authSeq
      if (nextUser) {
        try {
          await ensureUserBootstrap(nextUser)
        } catch (err) {
          console.error('Bootstrap error:', err)
          toast.error('Gagal menyiapkan akun')
        }
        if (cancelled || seq !== authSeq) return
        setUser((prev) =>
          prev.uid === nextUser.uid
            ? prev
            : normalizeUserDoc(nextUser.uid, {}, nextUser.email || ''),
        )
      } else {
        setPaydayConfig(null)
        setReflectionMap({})
        setPockets([])
        setTransactions([])
        setCustomCategories([])
      }
      if (cancelled || seq !== authSeq) return
      setFbUser(nextUser ?? null)
    })
    return () => {
      cancelled = true
      unsub()
    }
  }, [])

  // Subscribe to Firestore user doc, pockets, transactions, payday config, and owner reflections when authenticated
  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser) return

    const unsubUser = subscribeUserDoc(
      fbUser.uid,
      fbUser.email || '',
      (docData) => setUser(docData),
      (err) => toast.error(`User sync error: ${err.message}`),
    )

    const unsubPockets = subscribePockets(
      fbUser.uid,
      (list) => setPockets(list),
      (err) => toast.error(`Pocket sync error: ${err.message}`),
    )

    const unsubTx = subscribeTransactions(
      fbUser.uid,
      (list) => setTransactions(list),
      (err) => toast.error(`Transactions sync error: ${err.message}`),
    )

    const unsubCats = subscribeCategories(
      fbUser.uid,
      (list) => setCustomCategories(list),
      (err) => toast.error(`Categories sync error: ${err.message}`),
    )

    const unsubPayday = subscribePaydayConfig(
      fbUser.uid,
      (cfg) => setPaydayConfig(cfg),
      (err) => toast.error(`Payday sync error: ${err.message}`),
    )

    const unsubReflections = subscribeUserReflections(
      fbUser.uid,
      (map) => setReflectionMap(map),
      (err) => toast.error(`Reflection sync error: ${err.message}`),
    )

    return () => {
      unsubUser()
      unsubPockets()
      unsubTx()
      unsubCats()
      unsubPayday()
      unsubReflections()
    }
  }, [fbUser])

  const effectiveUser = useMemo<UserDoc>(
    () =>
      isFirebaseConfigured && fbUser
        ? {
            ...user,
            settings: {
              ...user.settings,
              paydayConfig,
            },
          }
        : user,
    [user, paydayConfig, fbUser],
  )

  const hydratedTransactions = useMemo<Transaction[]>(() => {
    if (!isFirebaseConfigured || !fbUser) return transactions
    return transactions.map((tx) => {
      if (tx.createdByUid !== effectiveUser.uid) {
        if (tx.reflectionTag === undefined) return tx
        const { reflectionTag: _omit, ...rest } = tx
        return rest
      }
      const tag = reflectionMap[tx.id] ?? null
      return tag ? { ...tx, reflectionTag: tag } : { ...tx, reflectionTag: null }
    })
  }, [transactions, reflectionMap, effectiveUser.uid, fbUser])

  const locale: Locale = effectiveUser.profile.locale
  const hideAmounts = effectiveUser.settings.hideAmounts
  const hasCouple = Boolean(effectiveUser.couple.coupleId)
  const monthKey = getMonthKey(viewYear, viewMonth)
  const isAtCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth()

  const softDowngrade = useMemo(
    () => computeSoftDowngrade(effectiveUser, pockets, customCategories),
    [effectiveUser, pockets, customCategories],
  )

  const pocketSoftDowngrade = useMemo(
    () => ({
      isDowngraded: softDowngrade.isDowngraded,
      lockedPocketIds: softDowngrade.lockedPocketIds,
      canCreatePocket: canCreatePocket(effectiveUser, pockets, 'private').allowed,
      canUseShared:
        isProActive(effectiveUser) ||
        pockets.filter((p) => !p.archived && p.visibility === 'shared').length <
          TIER_LIMITS.MAX_FREE_SHARED_POCKETS,
    }),
    [softDowngrade.isDowngraded, softDowngrade.lockedPocketIds, effectiveUser, pockets],
  )

  const writablePockets = useMemo(
    () =>
      pockets.filter(
        (p) =>
          !p.archived &&
          p.writableUids.includes(effectiveUser.uid) &&
          !softDowngrade.lockedPocketIds.has(p.id),
      ),
    [pockets, effectiveUser.uid, softDowngrade.lockedPocketIds],
  )

  const onboardingStorageKey = `expense-kita:onboarding-dismissed:${effectiveUser.uid}`

  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser) return
    try {
      const dismissed = window.localStorage.getItem(onboardingStorageKey)
      if (!dismissed) {
        setOnboardingOpen(true)
      }
    } catch {
      // Ignore storage errors (private browsing / SSR)
    }
  }, [fbUser, onboardingStorageKey])

  function handleDismissOnboarding() {
    setOnboardingOpen(false)
    try {
      window.localStorage.setItem(onboardingStorageKey, '1')
    } catch {
      // Ignore storage errors
    }
  }

  const allVisiblePockets = useMemo(
    () => filterPocketsByScope(pockets, 'self', effectiveUser.uid),
    [pockets, effectiveUser.uid],
  )

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1)
      setViewMonth(11)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  function nextMonth() {
    if (isAtCurrentMonth) return
    if (viewMonth === 11) {
      setViewYear((y) => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  async function handleQuickLog(payload: QuickLogPayload) {
    const normalizedPayload = {
      ...payload,
      reflectionTag: payload.reflectionTag ?? null,
    }

    if (editingTx) {
      if (isFirebaseConfigured && fbUser) {
        try {
          await updateTransactionInDb(
            effectiveUser,
            pockets,
            editingTx,
            normalizedPayload,
            hydratedTransactions,
          )
          toast.success(locale === 'en' ? 'Updated' : 'Diperbarui ✨')
        } catch (err: unknown) {
          toast.error((err as Error)?.message || 'Gagal memperbarui')
        }
        return
      }

      const monthKeyNext = payload.date.slice(0, 7)
      setTransactions((prev) =>
        prev.map((item) => {
          if (editingTx.transferGroupId && item.transferGroupId === editingTx.transferGroupId) {
            return {
              ...item,
              amount: payload.amount,
              note: payload.note || item.note,
              date: payload.date,
              monthKey: monthKeyNext,
            }
          }
          if (item.id === editingTx.id) {
            const targetPocket = pockets.find((p) => p.id === payload.pocketId)
            return {
              ...item,
              type: payload.type,
              amount: payload.amount,
              categoryId: payload.categoryId,
              note: payload.note,
              date: payload.date,
              monthKey: monthKeyNext,
              pocketId: targetPocket ? targetPocket.id : item.pocketId,
              readableUids: targetPocket ? targetPocket.readableUids : item.readableUids,
              writableUids: targetPocket ? targetPocket.writableUids : item.writableUids,
              ...(editingTx.createdByUid === effectiveUser.uid
                ? {
                    reflectionTag:
                      payload.type === 'expense' ? (payload.reflectionTag ?? null) : null,
                  }
                : {}),
            }
          }
          return item
        }),
      )
      toast.success(locale === 'en' ? 'Updated' : 'Diperbarui ✨')
      return
    }

    if (isFirebaseConfigured && fbUser) {
      try {
        await addTransactionInDb(effectiveUser, pockets, normalizedPayload)
        toast.success(locale === 'en' ? 'Saved' : 'Tersimpan ✨')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal menyimpan')
      }
      return
    }

    const sourcePocket = pockets.find((p) => p.id === payload.pocketId)
    if (!sourcePocket) return

    const createdAt = Date.now()
    const txMonthKey = payload.date.slice(0, 7)

    if (payload.type === 'transfer' && payload.toPocketId) {
      const destPocket = pockets.find((p) => p.id === payload.toPocketId)
      if (!destPocket) return
      const groupId = `grp-${createdAt}`
      const isCrossPrivacy =
        sourcePocket.visibility === 'private' && destPocket.visibility !== 'private'

      const outLeg: Transaction = {
        id: `tx-out-${createdAt}`,
        pocketId: sourcePocket.id,
        type: 'transfer',
        amount: payload.amount,
        categoryId: 'lainnya',
        note: payload.note || `Transfer → ${destPocket.name}`,
        date: payload.date,
        monthKey: txMonthKey,
        createdByUid: effectiveUser.uid,
        createdByName: effectiveUser.profile.displayName,
        transferGroupId: groupId,
        transferDirection: 'out',
        counterpartyLabel: destPocket.name,
        readableUids: sourcePocket.readableUids,
        writableUids: sourcePocket.writableUids,
        createdAt,
      }

      const inLeg: Transaction = {
        id: `tx-in-${createdAt}`,
        pocketId: destPocket.id,
        type: 'transfer',
        amount: payload.amount,
        categoryId: 'lainnya',
        note:
          payload.note ||
          (isCrossPrivacy
            ? `Transfer dari ${effectiveUser.profile.displayName}`
            : `Transfer ← ${sourcePocket.name}`),
        date: payload.date,
        monthKey: txMonthKey,
        createdByUid: effectiveUser.uid,
        createdByName: effectiveUser.profile.displayName,
        transferGroupId: groupId,
        transferDirection: 'in',
        counterpartyLabel: isCrossPrivacy
          ? `Transfer dari ${effectiveUser.profile.displayName}`
          : sourcePocket.name,
        readableUids: destPocket.readableUids,
        writableUids: destPocket.writableUids,
        createdAt,
      }

      setTransactions((prev) => [inLeg, outLeg, ...prev])
    } else {
      const newTx: Transaction = {
        id: `tx-${createdAt}`,
        pocketId: sourcePocket.id,
        type: payload.type,
        amount: payload.amount,
        categoryId: payload.categoryId,
        note: payload.note,
        date: payload.date,
        monthKey: txMonthKey,
        createdByUid: effectiveUser.uid,
        createdByName: effectiveUser.profile.displayName,
        readableUids: sourcePocket.readableUids,
        writableUids: sourcePocket.writableUids,
        createdAt,
        reflectionTag: payload.type === 'expense' ? (payload.reflectionTag ?? null) : null,
      }
      setTransactions((prev) => [newTx, ...prev])
    }

    setUser((prev) => ({
      ...prev,
      settings: { ...prev.settings, lastUsedPocketId: sourcePocket.id },
    }))
    toast.success(locale === 'en' ? 'Saved' : 'Tersimpan ✨')
  }

  async function handleExecutePaydaySplit(payload: ExecutePaydaySplitPayload) {
    const t = COPY[locale]
    if (isFirebaseConfigured && fbUser) {
      try {
        await executePaydaySplitInDb(effectiveUser, pockets, payload)
        toast.success(t.ritualSuccessToast)
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal menjalankan Ritual Gajian')
        throw err
      }
      return
    }

    if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(payload.date)) {
      throw new Error('Invalid payday date format (expected YYYY-MM-DD)')
    }

    const salaryAmount = Math.round(payload.salaryAmount)
    if (!Number.isFinite(salaryAmount) || salaryAmount <= 0) {
      throw new Error('Salary amount must be greater than 0')
    }

    const allocCheck = validatePaydayAllocations(payload.allocations)
    if (!allocCheck.valid) {
      throw new Error(`Invalid payday allocations: ${allocCheck.error}`)
    }

    const sourcePocket = pockets.find((p) => p.id === payload.sourcePocketId)
    if (
      !sourcePocket ||
      sourcePocket.archived ||
      !sourcePocket.writableUids.includes(effectiveUser.uid)
    ) {
      throw new Error('Source pocket is invalid or not writable')
    }

    for (const alloc of payload.allocations) {
      if (alloc.pct > 0) {
        const destPocket = pockets.find((p) => p.id === alloc.pocketId)
        if (
          !destPocket ||
          destPocket.archived ||
          !destPocket.writableUids.includes(effectiveUser.uid)
        ) {
          throw new Error(`Destination pocket not writable: ${alloc.pocketId}`)
        }
      }
    }

    const splits = computePaydaySplits(salaryAmount, payload.allocations)
    const createdAt = Date.now()
    const txMonthKey = payload.date.slice(0, 7)
    const createdTxs: Transaction[] = []

    if (payload.recordSalaryIncome) {
      createdTxs.push({
        id: `tx-gajian-inc-${createdAt}`,
        pocketId: sourcePocket.id,
        type: 'income',
        amount: salaryAmount,
        categoryId: 'gaji',
        note: (payload.note?.trim() || 'Ritual Gajian').slice(0, 300),
        date: payload.date,
        monthKey: txMonthKey,
        createdByUid: effectiveUser.uid,
        createdByName: effectiveUser.profile.displayName,
        readableUids: sourcePocket.readableUids,
        writableUids: sourcePocket.writableUids,
        createdAt,
      })
    }

    splits.forEach((item, idx) => {
      if (item.amount <= 0 || item.pocketId === sourcePocket.id) return
      const destPocket = pockets.find((p) => p.id === item.pocketId)
      if (!destPocket) return

      const groupId = `grp-gajian-${createdAt}-${idx}`
      const isCrossPrivacy =
        sourcePocket.visibility === 'private' && destPocket.visibility !== 'private'

      const outLeg: Transaction = {
        id: `tx-gajian-out-${createdAt}-${idx}`,
        pocketId: sourcePocket.id,
        type: 'transfer',
        amount: item.amount,
        categoryId: 'lainnya',
        note: `Ritual Gajian → ${destPocket.name}`.slice(0, 300),
        date: payload.date,
        monthKey: txMonthKey,
        createdByUid: effectiveUser.uid,
        createdByName: effectiveUser.profile.displayName,
        transferGroupId: groupId,
        transferDirection: 'out',
        counterpartyLabel: destPocket.name,
        readableUids: sourcePocket.readableUids,
        writableUids: sourcePocket.writableUids,
        createdAt,
      }

      const inLeg: Transaction = {
        id: `tx-gajian-in-${createdAt}-${idx}`,
        pocketId: destPocket.id,
        type: 'transfer',
        amount: item.amount,
        categoryId: 'lainnya',
        note: (isCrossPrivacy
          ? `Transfer dari ${effectiveUser.profile.displayName}`
          : `Ritual Gajian ← ${sourcePocket.name}`
        ).slice(0, 300),
        date: payload.date,
        monthKey: txMonthKey,
        createdByUid: effectiveUser.uid,
        createdByName: effectiveUser.profile.displayName,
        transferGroupId: groupId,
        transferDirection: 'in',
        counterpartyLabel: isCrossPrivacy
          ? `Transfer dari ${effectiveUser.profile.displayName}`
          : sourcePocket.name,
        readableUids: destPocket.readableUids,
        writableUids: destPocket.writableUids,
        createdAt,
      }

      createdTxs.push(outLeg, inLeg)
    })

    setTransactions((prev) => [...createdTxs, ...prev])
    setUser((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        lastUsedPocketId: sourcePocket.id,
        paydayConfig: {
          sourcePocketId: sourcePocket.id,
          lastPaydayMonthKey: getPaydayCycleKey(payload.date),
          allocations: payload.allocations.map((a) => ({
            id: a.id,
            label: a.label,
            pct: a.pct,
            pocketId: a.pocketId,
          })),
        },
      },
    }))
    toast.success(t.ritualSuccessToast)
  }

  async function handleCreatePrivateJajan() {
    const gate = canCreatePocket(effectiveUser, pockets, 'private')
    if (!pocketSoftDowngrade.canCreatePocket || !gate.allowed) {
      toast.error(
        locale === 'en'
          ? 'Free plan pocket limit reached (max 3). Upgrade to Pro or archive an older pocket.'
          : 'Batas pocket Gratis tercapai (maks 3). Upgrade Pro atau arsipkan pocket lama.',
      )
      setTab('profil')
      setShowUpgrade(true)
      return
    }

    await handleCreatePocket({
      name: locale === 'en' ? 'Private Treat' : 'Jajan Pribadi',
      icon: '🧋',
      color: '#0F766E',
      mode: 'budget',
      visibility: 'private',
      initialBalance: 0,
      monthlyBudget: 500_000,
      targetAmount: null,
      archived: false,
      isLiquidSavings: false,
      targetDate: null,
      sinkingTemplateId: null,
    })
    setTab('pocket')
  }

  async function handleDeleteTx(tx: Transaction) {
    if (isFirebaseConfigured && fbUser) {
      try {
        await deleteTransactionInDb(tx, hydratedTransactions, effectiveUser.uid)
        toast.success(locale === 'en' ? 'Deleted' : 'Dihapus')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal hapus')
      }
      return
    }

    setTransactions((prev) =>
      tx.transferGroupId
        ? prev.filter((item) => item.transferGroupId !== tx.transferGroupId)
        : prev.filter((item) => item.id !== tx.id),
    )
    toast.success(locale === 'en' ? 'Deleted' : 'Dihapus')
  }

  async function handleCreatePocket(
    draft: Omit<Pocket, 'id' | 'createdAt' | 'ownerUid' | 'coupleId' | 'readableUids' | 'writableUids'>,
  ) {
    if (isFirebaseConfigured && fbUser) {
      try {
        await createPocketInDb(effectiveUser, draft)
        toast.success(locale === 'en' ? 'Pocket created' : 'Pocket dibuat')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal buat pocket')
      }
      return
    }

    const partnerUid = effectiveUser.couple.partnerUid
    const readableUids =
      draft.visibility === 'private' || !partnerUid
        ? [effectiveUser.uid]
        : [effectiveUser.uid, partnerUid]
    const writableUids =
      draft.visibility === 'shared' && partnerUid
        ? [effectiveUser.uid, partnerUid]
        : [effectiveUser.uid]

    const newPocket: Pocket = {
      ...draft,
      id: `p-${Date.now()}`,
      ownerUid: effectiveUser.uid,
      coupleId: draft.visibility === 'private' ? null : effectiveUser.couple.coupleId,
      readableUids,
      writableUids,
      createdAt: Date.now(),
    }
    setPockets((prev) => [...prev, newPocket])
    toast.success(locale === 'en' ? 'Pocket created' : 'Pocket dibuat')
  }

  async function handleUpdatePocket(pocket: Pocket, updates: PocketEditableFields) {
    if (isFirebaseConfigured && fbUser) {
      try {
        await updatePocketInDb(effectiveUser, pocket, updates)
        toast.success(locale === 'en' ? 'Pocket updated' : 'Pocket diperbarui ✨')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal memperbarui pocket')
      }
      return
    }

    const partnerUid = effectiveUser.couple.partnerUid
    setPockets((prev) =>
      prev.map((p) => {
        if (p.id !== pocket.id) return p
        const nextVis =
          pocket.ownerUid === effectiveUser.uid && updates.visibility
            ? updates.visibility
            : p.visibility
        const readableUids =
          nextVis === 'private' || !partnerUid ? [p.ownerUid] : [p.ownerUid, partnerUid]
        const writableUids =
          nextVis === 'shared' && partnerUid ? [p.ownerUid, partnerUid] : [p.ownerUid]
        return {
          ...p,
          ...updates,
          visibility: nextVis,
          coupleId: nextVis === 'private' ? null : effectiveUser.couple.coupleId,
          readableUids,
          writableUids,
        }
      }),
    )
    toast.success(locale === 'en' ? 'Pocket updated' : 'Pocket diperbarui ✨')
  }

  async function handleCreateCategory(draft: { label: string; emoji: string; color: string }) {
    if (isFirebaseConfigured && fbUser) {
      try {
        await createCategoryInDb(effectiveUser, draft)
        toast.success(locale === 'en' ? 'Category added' : 'Kategori ditambahkan')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal menambah kategori')
      }
      return
    }

    const trimmed = draft.label.trim()
    setCustomCategories((prev) => [
      ...prev,
      {
        id: `cat-${Date.now()}`,
        ownerUid: effectiveUser.uid,
        labelId: trimmed,
        labelEn: trimmed,
        emoji: draft.emoji,
        color: draft.color,
        isCustom: true,
        createdAt: Date.now(),
      },
    ])
    toast.success(locale === 'en' ? 'Category added' : 'Kategori ditambahkan')
  }

  async function handleDeleteCategory(catId: string) {
    if (isFirebaseConfigured && fbUser) {
      try {
        await deleteCategoryInDb(catId)
        toast.success(locale === 'en' ? 'Category deleted' : 'Kategori dihapus')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal menghapus kategori')
      }
      return
    }

    setCustomCategories((prev) => prev.filter((c) => c.id !== catId))
    toast.success(locale === 'en' ? 'Category deleted' : 'Kategori dihapus')
  }

  async function handleArchivePocket(pocketId: string) {
    if (isFirebaseConfigured && fbUser) {
      try {
        await archivePocketInDb(pocketId)
        toast.success(locale === 'en' ? 'Pocket archived' : 'Pocket diarsipkan')
      } catch (err: unknown) {
        toast.error((err as Error)?.message || 'Gagal arsipkan pocket')
      }
      return
    }

    setPockets((prev) => prev.map((p) => (p.id === pocketId ? { ...p, archived: true } : p)))
    toast.success(locale === 'en' ? 'Pocket archived' : 'Pocket diarsipkan')
  }

  async function handleToggleHide() {
    const next = !hideAmounts
    setUser((prev) => ({ ...prev, settings: { ...prev.settings, hideAmounts: next } }))
    if (isFirebaseConfigured && fbUser) {
      try {
        await updateUserHideAmountsInDb(effectiveUser.uid, next)
      } catch (err) {
        console.error(err)
      }
    }
  }

  async function handleChangeLocale(nextLocale: Locale) {
    setUser((prev) => ({ ...prev, profile: { ...prev.profile, locale: nextLocale } }))
    if (isFirebaseConfigured && fbUser) {
      try {
        await updateUserLocaleInDb(effectiveUser.uid, nextLocale)
      } catch (err) {
        console.error(err)
      }
    }
  }

  function handleToggleDemoCouple() {
    setUser((prev) => {
      const nextHasCouple = !prev.couple.coupleId
      if (!nextHasCouple) setScope('self')
      return {
        ...prev,
        couple: {
          ...prev.couple,
          coupleId: nextHasCouple ? DEMO_USER.couple.coupleId : null,
          partnerUid: nextHasCouple ? DEMO_USER.couple.partnerUid : null,
          partnerName: nextHasCouple ? DEMO_USER.couple.partnerName : null,
        },
      }
    })
  }

  if (isFirebaseConfigured && fbUser === undefined) {
    return (
      <div className="min-h-screen bg-[var(--background)] flex flex-col items-center justify-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)] animate-pulse">
          <Wallet className="h-6 w-6" strokeWidth={2} />
        </div>
        <p className="text-xs font-bold text-[var(--muted-foreground)]">Memuat Expense Kita...</p>
      </div>
    )
  }

  if (isFirebaseConfigured && fbUser === null) {
    return (
      <>
        <Toaster position="top-center" />
        {authView === 'landing' ? (
          <LandingPage
            locale={authLocale}
            onChangeLocale={setAuthLocale}
            onSignInClick={() => setAuthView('login')}
            onSignUpClick={() => setAuthView('register')}
          />
        ) : (
          <AuthScreen
            locale={authLocale}
            onChangeLocale={setAuthLocale}
            initialMode={authView}
            onBack={() => setAuthView('landing')}
          />
        )}
      </>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--canvas)] pb-24">
      <Toaster position="top-center" />

      <TopBar
        viewYear={viewYear}
        viewMonth={viewMonth}
        onPrevMonth={prevMonth}
        onNextMonth={nextMonth}
        canGoNext={!isAtCurrentMonth}
        hasCouple={hasCouple}
        partnerName={effectiveUser.couple.partnerName}
        scope={scope}
        onChangeScope={setScope}
        hideAmounts={hideAmounts}
        onToggleHide={handleToggleHide}
        locale={locale}
      />

      <main className="mx-auto max-w-lg px-4 py-4">
        <RenewalBanner
          user={effectiveUser}
          locale={locale}
          lockedPocketCount={softDowngrade.lockedPocketIds.size}
          onRenewClick={() => {
            setTab('profil')
            setShowUpgrade(true)
          }}
        />
        {tab === 'beranda' && (
          <BerandaPage
            user={effectiveUser}
            pockets={pockets}
            transactions={hydratedTransactions}
            customCategories={customCategories}
            currentUid={effectiveUser.uid}
            scope={scope}
            monthKey={monthKey}
            hideAmounts={hideAmounts}
            locale={locale}
            onEditTransaction={(tx) => {
              setEditingTx(tx)
              setQuickLogOpen(true)
            }}
            onDeleteTransaction={handleDeleteTx}
            onQuickLogClick={() => {
              setEditingTx(null)
              setQuickLogOpen(true)
            }}
            onOpenRitualGajian={() => setShowRitualGajian(true)}
          />
        )}

        {tab === 'pocket' && (
          <PocketPage
            user={effectiveUser}
            pockets={pockets}
            transactions={hydratedTransactions}
            scope={scope}
            monthKey={monthKey}
            hideAmounts={hideAmounts}
            locale={locale}
            onCreatePocket={handleCreatePocket}
            onUpdatePocket={handleUpdatePocket}
            onArchivePocket={handleArchivePocket}
            onOpenUpgrade={() => {
              setTab('profil')
              setShowUpgrade(true)
            }}
            onOpenRitualGajian={() => setShowRitualGajian(true)}
            softDowngrade={pocketSoftDowngrade}
          />
        )}

        {tab === 'ringkasan' && (
          <RingkasanPage
            user={effectiveUser}
            pockets={pockets}
            transactions={hydratedTransactions}
            customCategories={customCategories}
            scope={scope}
            viewYear={viewYear}
            viewMonth={viewMonth}
            hideAmounts={hideAmounts}
            locale={locale}
            onOpenUpgrade={() => {
              setTab('profil')
              setShowUpgrade(true)
            }}
            onCreatePrivateJajan={handleCreatePrivateJajan}
            onGoToPockets={() => setTab('pocket')}
          />
        )}

        {tab === 'profil' && (
          <ProfilPage
            user={effectiveUser}
            customCategories={customCategories}
            isDemoMode={!isFirebaseConfigured}
            locale={locale}
            onChangeLocale={handleChangeLocale}
            onToggleDemoCouple={handleToggleDemoCouple}
            onCreateCategory={handleCreateCategory}
            onDeleteCategory={handleDeleteCategory}
            onLogout={
              isFirebaseConfigured
                ? () => {
                    logout().catch((err) => toast.error((err as Error)?.message || 'Logout failed'))
                  }
                : undefined
            }
            showUpgrade={showUpgrade}
            onSetShowUpgrade={setShowUpgrade}
          />
        )}
      </main>

      <BottomNav
        activeTab={tab}
        onChangeTab={setTab}
        onOpenQuickLog={() => {
          setEditingTx(null)
          setQuickLogOpen(true)
        }}
        locale={locale}
      />

      <QuickLogSheet
        open={quickLogOpen}
        editingTx={editingTx}
        currentUid={effectiveUser.uid}
        userDisplayName={effectiveUser.profile.displayName}
        customCategories={customCategories}
        onClose={() => {
          setQuickLogOpen(false)
          setEditingTx(null)
        }}
        onSubmit={handleQuickLog}
        writablePockets={writablePockets}
        allVisiblePockets={allVisiblePockets}
        defaultPocketId={effectiveUser.settings.lastUsedPocketId}
        locale={locale}
        lockedPocketIds={softDowngrade.lockedPocketIds}
        recentTransactions={hydratedTransactions}
      />

      <RitualGajianModal
        open={showRitualGajian}
        onClose={() => setShowRitualGajian(false)}
        user={effectiveUser}
        pockets={pockets}
        transactions={hydratedTransactions}
        locale={locale}
        hideAmounts={hideAmounts}
        lockedPocketIds={softDowngrade.lockedPocketIds}
        onExecutePaydaySplit={handleExecutePaydaySplit}
      />

      <OnboardingModal
        isOpen={onboardingOpen}
        locale={locale}
        onClose={handleDismissOnboarding}
        onQuickLogClick={() => {
          handleDismissOnboarding()
          setEditingTx(null)
          setQuickLogOpen(true)
        }}
        onGoToPockets={() => {
          handleDismissOnboarding()
          setTab('pocket')
        }}
      />
    </div>
  )
}
