import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'
import type { QuickLogPayload } from '../components/QuickLogSheet'
import { getPaydayCycleKey } from '../lib/date'
import { db } from '../lib/firebase'
import { computePaydaySplits, validatePaydayAllocations } from '../lib/financialCraft'
import type {
  Category,
  Locale,
  PaydayConfig,
  PaydaySplitAllocation,
  Pocket,
  ReflectionTag,
  Transaction,
  UserDoc,
} from '../types/models'

export type TransactionInputPayload = QuickLogPayload & {
  reflectionTag?: ReflectionTag | null
}

function isValidReflectionTag(tag: unknown): tag is ReflectionTag {
  return tag === 'puas' || tag === 'biasa' || tag === 'impulsif'
}

function isValidDateString(dateStr: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dateStr)
}

function requireDb() {
  if (!db) throw new Error('Firestore is not initialized')
  return db
}

export function normalizeUserDoc(uid: string, raw: Record<string, unknown>, emailFallback = ''): UserDoc {
  const profile = (raw.profile as UserDoc['profile']) || {
    displayName: emailFallback.split('@')[0] || 'Kamu',
    email: emailFallback,
    photoURL: null,
    locale: 'id',
    currency: 'IDR',
    createdAt: Date.now(),
  }

  const billing = (raw.billing as UserDoc['billing']) || {
    plan: 'free',
    status: 'none',
    proExpiresAt: null,
    lifetimeSeatNumber: null,
    aiQuotaMonthly: 0,
    lastOrderId: null,
  }

  const couple = (raw.couple as UserDoc['couple']) || {
    coupleId: null,
    partnerUid: null,
    partnerName: null,
    inheritedPro: false,
    inheritedProExpiresAt: null,
    lastUnpairedAt: null,
    pairCountThisYear: 0,
  }

  const settings = (raw.settings as UserDoc['settings']) || {
    lastUsedPocketId: '',
    hideAmounts: false,
  }

  return { uid, profile, billing, couple, settings }
}

export function subscribeUserDoc(
  uid: string,
  emailFallback: string,
  onData: (userDoc: UserDoc) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  return onSnapshot(
    doc(firestore, 'users', uid),
    (snap) => {
      if (!snap.exists()) return
      onData(normalizeUserDoc(uid, snap.data(), emailFallback))
    },
    (err) => onError(err),
  )
}

export function subscribePockets(
  uid: string,
  onData: (pockets: Pocket[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const q = query(collection(firestore, 'pockets'), where('readableUids', 'array-contains', uid))
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Pocket), id: d.id }))
        .sort((a, b) => a.createdAt - b.createdAt)
      onData(list)
    },
    (err) => onError(err),
  )
}

export function subscribeTransactions(
  uid: string,
  onData: (transactions: Transaction[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const q = query(collection(firestore, 'transactions'), where('readableUids', 'array-contains', uid))
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Transaction), id: d.id }))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
      onData(list)
    },
    (err) => onError(err),
  )
}

export async function createPocketInDb(
  user: UserDoc,
  draft: Omit<Pocket, 'id' | 'createdAt' | 'ownerUid' | 'coupleId' | 'readableUids' | 'writableUids'>,
): Promise<void> {
  const firestore = requireDb()
  const id = `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const partnerUid = user.couple.partnerUid
  const readableUids =
    draft.visibility === 'private' || !partnerUid ? [user.uid] : [user.uid, partnerUid]
  const writableUids =
    draft.visibility === 'shared' && partnerUid ? [user.uid, partnerUid] : [user.uid]

  const pocket: Pocket = {
    ...draft,
    id,
    ownerUid: user.uid,
    coupleId: draft.visibility === 'private' ? null : user.couple.coupleId,
    isLiquidSavings: draft.isLiquidSavings ?? null,
    targetDate: draft.targetDate?.trim() || null,
    sinkingTemplateId: draft.sinkingTemplateId ?? null,
    readableUids,
    writableUids,
    createdAt: Date.now(),
  }

  const batch = writeBatch(firestore)
  batch.set(doc(firestore, 'pockets', id), pocket)
  await batch.commit()
}

export type PocketEditableFields = Partial<
  Pick<
    Pocket,
    | 'name'
    | 'icon'
    | 'color'
    | 'mode'
    | 'visibility'
    | 'initialBalance'
    | 'monthlyBudget'
    | 'targetAmount'
    | 'isLiquidSavings'
    | 'targetDate'
    | 'sinkingTemplateId'
  >
>

export async function updatePocketInDb(
  user: UserDoc,
  pocket: Pocket,
  updates: PocketEditableFields,
): Promise<void> {
  const firestore = requireDb()
  const payload: Record<string, unknown> = {}

  if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 60)
  if (updates.icon !== undefined) payload.icon = updates.icon
  if (updates.color !== undefined) payload.color = updates.color
  if (updates.mode !== undefined) payload.mode = updates.mode
  if (updates.initialBalance !== undefined) payload.initialBalance = updates.initialBalance
  if (updates.monthlyBudget !== undefined) payload.monthlyBudget = updates.monthlyBudget
  if (updates.targetAmount !== undefined) payload.targetAmount = updates.targetAmount
  if (updates.isLiquidSavings !== undefined) {
    payload.isLiquidSavings = updates.isLiquidSavings ?? null
  }
  if (updates.targetDate !== undefined) {
    payload.targetDate = updates.targetDate?.trim() || null
  }
  if (updates.sinkingTemplateId !== undefined) {
    payload.sinkingTemplateId = updates.sinkingTemplateId ?? null
  }

  if (pocket.ownerUid === user.uid && updates.visibility !== undefined) {
    const partnerUid = user.couple.partnerUid
    const vis = updates.visibility
    payload.visibility = vis
    payload.coupleId = vis === 'private' ? null : user.couple.coupleId
    payload.readableUids = vis === 'private' || !partnerUid ? [user.uid] : [user.uid, partnerUid]
    payload.writableUids = vis === 'shared' && partnerUid ? [user.uid, partnerUid] : [user.uid]
  }

  await updateDoc(doc(firestore, 'pockets', pocket.id), payload)
}

export async function archivePocketInDb(pocketId: string): Promise<void> {
  const firestore = requireDb()
  await updateDoc(doc(firestore, 'pockets', pocketId), { archived: true })
}

export function subscribeCategories(
  uid: string,
  onData: (categories: Category[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const q = query(collection(firestore, 'categories'), where('readableUids', 'array-contains', uid))
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Category), id: d.id }))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
      onData(list)
    },
    (err) => onError(err),
  )
}

export async function createCategoryInDb(
  user: UserDoc,
  draft: { label: string; emoji: string; color: string },
): Promise<void> {
  const firestore = requireDb()
  const id = `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const trimmed = draft.label.trim().slice(0, 50)
  const partnerUid = user.couple.partnerUid
  const readableUids = partnerUid ? [user.uid, partnerUid] : [user.uid]

  await setDoc(doc(firestore, 'categories', id), {
    id,
    ownerUid: user.uid,
    coupleId: user.couple.coupleId,
    label: trimmed,
    labelId: trimmed,
    labelEn: trimmed,
    emoji: draft.emoji.slice(0, 16),
    color: draft.color.slice(0, 20),
    isCustom: true,
    readableUids,
    createdAt: Date.now(),
  })
}

export async function deleteCategoryInDb(catId: string): Promise<void> {
  const firestore = requireDb()
  await deleteDoc(doc(firestore, 'categories', catId))
}

export function subscribeUserReflections(
  uid: string,
  onData: (reflections: Record<string, ReflectionTag>) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  return onSnapshot(
    collection(firestore, 'users', uid, 'reflections'),
    (snap) => {
      const map: Record<string, ReflectionTag> = {}
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>
        if (isValidReflectionTag(data.tag)) {
          map[d.id] = data.tag
        }
      }
      onData(map)
    },
    (err) => onError(err),
  )
}

export function subscribePaydayConfig(
  uid: string,
  onData: (config: PaydayConfig | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  return onSnapshot(
    doc(firestore, 'users', uid, 'private', 'paydayConfig'),
    (snap) => {
      if (!snap.exists()) {
        onData(null)
        return
      }
      const data = snap.data() as Record<string, unknown>
      const allocations = Array.isArray(data.allocations)
        ? (data.allocations as PaydaySplitAllocation[])
        : []
      onData({
        sourcePocketId: typeof data.sourcePocketId === 'string' ? data.sourcePocketId : '',
        lastPaydayMonthKey:
          typeof data.lastPaydayMonthKey === 'string' ? data.lastPaydayMonthKey : null,
        allocations,
      })
    },
    (err) => onError(err),
  )
}

export async function savePaydayConfigInDb(
  uid: string,
  paydayConfig: PaydayConfig,
): Promise<void> {
  const firestore = requireDb()
  await setDoc(doc(firestore, 'users', uid, 'private', 'paydayConfig'), {
    sourcePocketId: paydayConfig.sourcePocketId,
    lastPaydayMonthKey: paydayConfig.lastPaydayMonthKey ?? null,
    allocations: paydayConfig.allocations.map((a) => ({
      id: a.id,
      label: a.label,
      pct: a.pct,
      pocketId: a.pocketId,
    })),
    updatedAt: Date.now(),
  })
}

export async function addTransactionInDb(
  user: UserDoc,
  pockets: Pocket[],
  payload: TransactionInputPayload,
): Promise<void> {
  const firestore = requireDb()
  const sourcePocket = pockets.find((p) => p.id === payload.pocketId)
  if (!sourcePocket) throw new Error('Source pocket not found')

  const createdAt = Date.now()
  const monthKey = payload.date.slice(0, 7)
  const batch = writeBatch(firestore)

  if (payload.type === 'transfer' && payload.toPocketId) {
    const destPocket = pockets.find((p) => p.id === payload.toPocketId)
    if (!destPocket) throw new Error('Destination pocket not found')

    const groupId = `grp-${createdAt}-${Math.random().toString(36).slice(2, 5)}`
    const isCrossPrivacy =
      sourcePocket.visibility === 'private' && destPocket.visibility !== 'private'

    const outId = `tx-out-${createdAt}`
    const inId = `tx-in-${createdAt}`

    const outLeg: Transaction = {
      id: outId,
      pocketId: sourcePocket.id,
      type: 'transfer',
      amount: payload.amount,
      categoryId: 'lainnya',
      note: (payload.note || `Transfer → ${destPocket.name}`).slice(0, 300),
      date: payload.date,
      monthKey,
      createdByUid: user.uid,
      createdByName: user.profile.displayName,
      transferGroupId: groupId,
      transferDirection: 'out',
      counterpartyLabel: destPocket.name,
      readableUids: sourcePocket.readableUids,
      writableUids: sourcePocket.writableUids,
      createdAt,
    }

    const inLeg: Transaction = {
      id: inId,
      pocketId: destPocket.id,
      type: 'transfer',
      amount: payload.amount,
      categoryId: 'lainnya',
      note: (
        payload.note ||
        (isCrossPrivacy
          ? `Transfer dari ${user.profile.displayName}`
          : `Transfer ← ${sourcePocket.name}`)
      ).slice(0, 300),
      date: payload.date,
      monthKey,
      createdByUid: user.uid,
      createdByName: user.profile.displayName,
      transferGroupId: groupId,
      transferDirection: 'in',
      counterpartyLabel: isCrossPrivacy
        ? `Transfer dari ${user.profile.displayName}`
        : sourcePocket.name,
      readableUids: destPocket.readableUids,
      writableUids: destPocket.writableUids,
      createdAt,
    }

    batch.set(doc(firestore, 'transactions', outId), outLeg)
    batch.set(doc(firestore, 'transactions', inId), inLeg)
  } else {
    const id = `tx-${createdAt}-${Math.random().toString(36).slice(2, 6)}`
    const tx: Transaction = {
      id,
      pocketId: sourcePocket.id,
      type: payload.type,
      amount: payload.amount,
      categoryId: payload.categoryId,
      note: payload.note.slice(0, 300),
      date: payload.date,
      monthKey,
      createdByUid: user.uid,
      createdByName: user.profile.displayName,
      readableUids: sourcePocket.readableUids,
      writableUids: sourcePocket.writableUids,
      createdAt,
    }
    batch.set(doc(firestore, 'transactions', id), tx)

    if (payload.type === 'expense' && isValidReflectionTag(payload.reflectionTag)) {
      batch.set(doc(firestore, 'users', user.uid, 'reflections', id), {
        txId: id,
        tag: payload.reflectionTag,
        updatedAt: createdAt,
      })
    }
  }

  batch.update(doc(firestore, 'users', user.uid), {
    'settings.lastUsedPocketId': sourcePocket.id,
  })

  await batch.commit()
}

export async function updateTransactionInDb(
  user: UserDoc,
  pockets: Pocket[],
  editingTx: Transaction,
  payload: TransactionInputPayload,
  allTransactions: Transaction[],
): Promise<void> {
  const firestore = requireDb()
  const monthKey = payload.date.slice(0, 7)
  const batch = writeBatch(firestore)

  if (editingTx.type === 'transfer' && editingTx.transferGroupId) {
    const legs = allTransactions.filter(
      (item) =>
        item.transferGroupId === editingTx.transferGroupId && item.writableUids.includes(user.uid),
    )
    for (const leg of legs) {
      batch.update(doc(firestore, 'transactions', leg.id), {
        amount: payload.amount,
        note: (payload.note || leg.note).slice(0, 300),
        date: payload.date,
        monthKey,
      })
    }
  } else {
    const updates: Record<string, unknown> = {
      type: payload.type,
      amount: payload.amount,
      categoryId: payload.categoryId,
      note: payload.note.slice(0, 300),
      date: payload.date,
      monthKey,
    }

    if (editingTx.createdByUid === user.uid && payload.pocketId !== editingTx.pocketId) {
      const targetPocket = pockets.find((p) => p.id === payload.pocketId)
      if (targetPocket) {
        updates.pocketId = targetPocket.id
        updates.readableUids = targetPocket.readableUids
        updates.writableUids = targetPocket.writableUids
      }
    }

    batch.update(doc(firestore, 'transactions', editingTx.id), updates)

    if (editingTx.createdByUid === user.uid && payload.reflectionTag !== undefined) {
      const reflectionRef = doc(firestore, 'users', user.uid, 'reflections', editingTx.id)
      if (payload.type === 'expense' && isValidReflectionTag(payload.reflectionTag)) {
        batch.set(reflectionRef, {
          txId: editingTx.id,
          tag: payload.reflectionTag,
          updatedAt: Date.now(),
        })
      } else {
        batch.delete(reflectionRef)
      }
    }
  }

  await batch.commit()
}

export async function deleteTransactionInDb(
  tx: Transaction,
  allTransactions: Transaction[],
  currentUid: string,
): Promise<void> {
  const firestore = requireDb()
  const batch = writeBatch(firestore)

  if (tx.transferGroupId) {
    const legs = allTransactions.filter(
      (item) =>
        item.transferGroupId === tx.transferGroupId && item.writableUids.includes(currentUid),
    )
    for (const leg of legs) {
      batch.delete(doc(firestore, 'transactions', leg.id))
    }
  } else {
    batch.delete(doc(firestore, 'transactions', tx.id))
    if (tx.createdByUid === currentUid) {
      batch.delete(doc(firestore, 'users', currentUid, 'reflections', tx.id))
    }
  }

  await batch.commit()
}

export interface ExecutePaydaySplitPayload {
  salaryAmount: number
  sourcePocketId: string
  date: string // YYYY-MM-DD WIB
  note?: string
  recordSalaryIncome: boolean
  allocations: PaydaySplitAllocation[]
}

export async function executePaydaySplitInDb(
  user: UserDoc,
  pockets: Pocket[],
  payload: ExecutePaydaySplitPayload,
): Promise<Transaction[]> {
  const firestore = requireDb()

  if (!isValidDateString(payload.date)) {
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
    !sourcePocket.writableUids.includes(user.uid)
  ) {
    throw new Error('Source pocket is invalid or not writable')
  }

  for (const alloc of payload.allocations) {
    if (alloc.pct > 0) {
      const destPocket = pockets.find((p) => p.id === alloc.pocketId)
      if (
        !destPocket ||
        destPocket.archived ||
        !destPocket.writableUids.includes(user.uid)
      ) {
        throw new Error(`Destination pocket not writable: ${alloc.pocketId}`)
      }
    }
  }

  const splits = computePaydaySplits(salaryAmount, payload.allocations)
  const createdAt = Date.now()
  const monthKey = payload.date.slice(0, 7)
  const createdTxs: Transaction[] = []
  const batch = writeBatch(firestore)

  if (payload.recordSalaryIncome) {
    const incomeTx: Transaction = {
      id: `tx-gajian-inc-${createdAt}`,
      pocketId: sourcePocket.id,
      type: 'income',
      amount: salaryAmount,
      categoryId: 'gaji',
      note: (payload.note?.trim() || 'Ritual Gajian').slice(0, 300),
      date: payload.date,
      monthKey,
      createdByUid: user.uid,
      createdByName: user.profile.displayName,
      readableUids: sourcePocket.readableUids,
      writableUids: sourcePocket.writableUids,
      createdAt,
    }
    batch.set(doc(firestore, 'transactions', incomeTx.id), incomeTx)
    createdTxs.push(incomeTx)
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
      monthKey,
      createdByUid: user.uid,
      createdByName: user.profile.displayName,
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
        ? `Transfer dari ${user.profile.displayName}`
        : `Ritual Gajian ← ${sourcePocket.name}`
      ).slice(0, 300),
      date: payload.date,
      monthKey,
      createdByUid: user.uid,
      createdByName: user.profile.displayName,
      transferGroupId: groupId,
      transferDirection: 'in',
      counterpartyLabel: isCrossPrivacy
        ? `Transfer dari ${user.profile.displayName}`
        : sourcePocket.name,
      readableUids: destPocket.readableUids,
      writableUids: destPocket.writableUids,
      createdAt,
    }

    batch.set(doc(firestore, 'transactions', outLeg.id), outLeg)
    batch.set(doc(firestore, 'transactions', inLeg.id), inLeg)
    createdTxs.push(outLeg, inLeg)
  })

  batch.update(doc(firestore, 'users', user.uid), {
    'settings.lastUsedPocketId': sourcePocket.id,
  })

  batch.set(doc(firestore, 'users', user.uid, 'private', 'paydayConfig'), {
    sourcePocketId: sourcePocket.id,
    lastPaydayMonthKey: getPaydayCycleKey(payload.date),
    allocations: payload.allocations.map((a) => ({
      id: a.id,
      label: a.label,
      pct: a.pct,
      pocketId: a.pocketId,
    })),
    updatedAt: createdAt,
  })

  await batch.commit()
  return createdTxs
}

export async function updateUserHideAmountsInDb(uid: string, hideAmounts: boolean): Promise<void> {
  const firestore = requireDb()
  await updateDoc(doc(firestore, 'users', uid), {
    'settings.hideAmounts': hideAmounts,
  })
}

export async function updateUserLocaleInDb(uid: string, locale: Locale): Promise<void> {
  const firestore = requireDb()
  await updateDoc(doc(firestore, 'users', uid), {
    'profile.locale': locale,
  })
}
