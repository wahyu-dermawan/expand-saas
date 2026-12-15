import type { QuickLogPayload } from '../components/QuickLogSheet'
import { getPaydayCycleKey } from '../lib/date'
import { computePaydaySplits, validatePaydayAllocations } from '../lib/financialCraft'
import { supabase } from '../lib/supabase'
import type {
  Category,
  CoupleScope,
  Locale,
  PaydayConfig,
  PaydaySplitAllocation,
  Pocket,
  PocketMode,
  PocketVisibility,
  ReflectionTag,
  SinkingTemplateId,
  Transaction,
  TransactionType,
  UserDoc,
} from '../types/models'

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
    | 'targetDate'
    | 'sinkingTemplateId'
    | 'isLiquidSavings'
  >
>

export interface ExecutePaydaySplitPayload {
  sourcePocketId: string
  salaryAmount: number
  recordSalaryIncome: boolean
  date: string
  note?: string
  allocations: PaydaySplitAllocation[]
}

export function buildFallbackUserDoc(uid: string, email = ''): UserDoc {
  return {
    uid,
    profile: {
      displayName: email.split('@')[0] || 'Pengguna',
      email,
      photoURL: null,
      locale: 'id',
      currency: 'IDR',
      createdAt: Date.now(),
    },
    billing: {
      plan: 'free',
      status: 'none',
      proExpiresAt: null,
      lifetimeSeatNumber: null,
      aiQuotaMonthly: 0,
      lastOrderId: null,
    },
    couple: {
      coupleId: null,
      partnerUid: null,
      partnerName: null,
      inheritedPro: false,
      inheritedProExpiresAt: null,
      lastUnpairedAt: null,
      pairCountThisYear: 0,
    },
    settings: {
      lastUsedPocketId: '',
      hideAmounts: false,
      hasSeenOnboarding: false,
      onboardingCompletedAt: null,
      paydayConfig: null,
    },
  }
}

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.')
  }
  return supabase
}

function toEpochMs(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

function toInt(val: unknown, fallback = 0): number {
  const n = typeof val === 'string' ? Number(val) : typeof val === 'number' ? val : NaN
  return Number.isFinite(n) ? Math.trunc(n) : fallback
}

export function mapUserRow(row: Record<string, unknown>, fallbackEmail = ''): UserDoc {
  const uid = String(row.uid || '')
  const email = String(row.email || fallbackEmail)
  const displayName = String(row.display_name || email.split('@')[0] || 'Pengguna')
  const locale: Locale = row.locale === 'en' ? 'en' : 'id'

  return {
    uid,
    profile: {
      displayName,
      email,
      photoURL: typeof row.photo_url === 'string' ? row.photo_url : null,
      locale,
      currency: 'IDR',
      createdAt: toEpochMs(row.created_at as string | undefined) ?? Date.now(),
    },
    billing: {
      plan: (row.billing_plan as UserDoc['billing']['plan']) || 'free',
      status: (row.billing_status as UserDoc['billing']['status']) || 'none',
      proExpiresAt: toEpochMs(row.pro_expires_at as string | undefined),
      lifetimeSeatNumber:
        typeof row.lifetime_seat_number === 'number' ? row.lifetime_seat_number : null,
      aiQuotaMonthly: toInt(row.ai_quota_monthly, 0),
      lastOrderId: typeof row.last_order_id === 'string' ? row.last_order_id : null,
    },
    couple: {
      coupleId: typeof row.couple_id === 'string' ? row.couple_id : null,
      partnerUid: typeof row.partner_uid === 'string' ? row.partner_uid : null,
      partnerName: typeof row.partner_name === 'string' ? row.partner_name : null,
      inheritedPro: Boolean(row.inherited_pro),
      inheritedProExpiresAt: toEpochMs(row.inherited_pro_expires_at as string | undefined),
      lastUnpairedAt: toEpochMs(row.last_unpaired_at as string | undefined),
      pairCountThisYear: toInt(row.pair_count_this_year, 0),
    },
    settings: {
      lastUsedPocketId: String(row.last_used_pocket_id || ''),
      hideAmounts: Boolean(row.hide_amounts),
      hasSeenOnboarding: Boolean(row.has_seen_onboarding),
      onboardingCompletedAt: toEpochMs(row.onboarding_completed_at as string | undefined),
      paydayConfig: null,
    },
  }
}

export function mapPocketRow(row: Record<string, unknown>): Pocket {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    coupleId: typeof row.couple_id === 'string' ? row.couple_id : null,
    name: String(row.name || 'Pocket'),
    color: String(row.color || '#0F766E'),
    icon: String(row.icon || 'icon:wallet'),
    mode: (row.mode as PocketMode) || 'wallet',
    visibility: (row.visibility as PocketVisibility) || 'private',
    initialBalance: toInt(row.initial_balance, 0),
    monthlyBudget: row.monthly_budget !== null && row.monthly_budget !== undefined ? toInt(row.monthly_budget) : null,
    targetAmount: row.target_amount !== null && row.target_amount !== undefined ? toInt(row.target_amount) : null,
    targetDate: typeof row.target_date === 'string' ? row.target_date : null,
    sinkingTemplateId: (row.sinking_template_id as SinkingTemplateId | null) ?? null,
    isLiquidSavings: typeof row.is_liquid_savings === 'boolean' ? row.is_liquid_savings : undefined,
    archived: Boolean(row.archived),
    readableUids: Array.isArray(row.readable_uids) ? (row.readable_uids as string[]) : [],
    writableUids: Array.isArray(row.writable_uids) ? (row.writable_uids as string[]) : [],
    createdAt: toEpochMs(row.created_at as string | undefined) ?? Date.now(),
  }
}

export function mapTransactionRow(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id),
    pocketId: String(row.pocket_id),
    type: (row.type as TransactionType) || 'expense',
    amount: toInt(row.amount, 0),
    categoryId: String(row.category_id || 'lainnya'),
    note: String(row.note || ''),
    date: String(row.date),
    monthKey: String(row.month_key),
    createdByUid: String(row.created_by_uid),
    createdByName: String(row.created_by_name || ''),
    transferGroupId: typeof row.transfer_group_id === 'string' ? row.transfer_group_id : undefined,
    transferDirection: (row.transfer_direction as 'out' | 'in' | undefined) || undefined,
    counterpartyLabel: typeof row.counterparty_label === 'string' ? row.counterparty_label : undefined,
    readableUids: Array.isArray(row.readable_uids) ? (row.readable_uids as string[]) : [],
    writableUids: Array.isArray(row.writable_uids) ? (row.writable_uids as string[]) : [],
    createdAt: toEpochMs(row.created_at as string | undefined) ?? Date.now(),
  }
}

export function mapCategoryRow(row: Record<string, unknown>): Category {
  return {
    id: String(row.id),
    emoji: String(row.emoji || 'icon:tag'),
    labelId: String(row.label_id || ''),
    labelEn: String(row.label_en || ''),
    color: String(row.color || '#0F766E'),
    isCustom: true,
    ownerUid: String(row.owner_uid),
    createdAt: toEpochMs(row.created_at as string | undefined) ?? Date.now(),
  }
}

// ============================================================================
// READ QUERIES (RLS-protected + date-scoped, zero unbounded table downloads)
// ============================================================================

export async function fetchUserDoc(uid: string, fallbackEmail = ''): Promise<UserDoc | null> {
  const client = requireSupabase()
  const { data, error } = await client.from('users').select('*').eq('uid', uid).maybeSingle()
  if (error) throw error
  return data ? mapUserRow(data as Record<string, unknown>, fallbackEmail) : null
}

export async function fetchPockets(): Promise<Pocket[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('pockets')
    .select('*')
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data || []).map((row) => mapPocketRow(row as Record<string, unknown>))
}

export async function fetchTransactionsScoped(minMonthKey?: string): Promise<Transaction[]> {
  const client = requireSupabase()
  let query = client
    .from('transactions')
    .select('*')
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1500)

  if (minMonthKey) {
    query = query.gte('month_key', minMonthKey)
  }

  const { data, error } = await query
  if (error) throw error
  return (data || []).map((row) => mapTransactionRow(row as Record<string, unknown>))
}

export async function fetchCategories(): Promise<Category[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('categories')
    .select('*')
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data || []).map((row) => mapCategoryRow(row as Record<string, unknown>))
}

export async function fetchReflections(uid: string): Promise<Record<string, ReflectionTag>> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('reflections')
    .select('transaction_id, tag')
    .eq('user_id', uid)
  if (error) throw error
  const map: Record<string, ReflectionTag> = {}
  for (const row of data || []) {
    const r = row as { transaction_id: string; tag: ReflectionTag }
    map[r.transaction_id] = r.tag
  }
  return map
}

export async function fetchPaydayConfig(uid: string): Promise<PaydayConfig | null> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('payday_configs')
    .select('*')
    .eq('user_id', uid)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const r = data as Record<string, unknown>
  return {
    sourcePocketId: String(r.source_pocket_id || ''),
    lastPaydayMonthKey: typeof r.last_payday_month_key === 'string' ? r.last_payday_month_key : null,
    allocations: Array.isArray(r.allocations) ? (r.allocations as PaydaySplitAllocation[]) : [],
  }
}

export async function fetchMonthlyDashboardRpc(monthKey: string, scope: CoupleScope) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_monthly_dashboard', {
    p_month_key: monthKey,
    p_scope: scope,
  })
  if (error) throw error
  return data as {
    month_key: string
    scope: string
    month_expense_total: number
    month_income_total: number
    total_balance: number
    pocket_summaries: Array<Record<string, unknown>>
    category_breakdown: Array<{ category_id: string; tx_count: number; total: number }>
  }
}

export async function fetchYearlyBarsRpc(year: number, scope: CoupleScope) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_yearly_bars', {
    p_year: year,
    p_scope: scope,
  })
  if (error) throw error
  return (data || []) as Array<{
    month_num: number
    month_key: string
    expense_total: number
    income_total: number
  }>
}

// ============================================================================
// MUTATIONS (RLS-enforced + BIGINT exact Rupiah)
// ============================================================================

export async function updateUserLocaleInSupabase(uid: string, locale: Locale): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('users').update({ locale }).eq('uid', uid)
  if (error) throw error
}

export async function updateUserHideAmountsInSupabase(
  uid: string,
  hideAmounts: boolean,
): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('users').update({ hide_amounts: hideAmounts }).eq('uid', uid)
  if (error) throw error
}

export async function createPocketInSupabase(
  user: UserDoc,
  draft: Omit<Pocket, 'id' | 'ownerUid' | 'coupleId' | 'readableUids' | 'writableUids' | 'createdAt'>,
): Promise<Pocket> {
  const client = requireSupabase()
  const partnerUid = user.couple.partnerUid
  const isPrivate = draft.visibility === 'private' || !partnerUid
  const readableUids = isPrivate ? [user.uid] : [user.uid, partnerUid]
  const writableUids = draft.visibility === 'shared' && partnerUid ? [user.uid, partnerUid] : [user.uid]

  const { data, error } = await client
    .from('pockets')
    .insert({
      owner_uid: user.uid,
      couple_id: isPrivate ? null : user.couple.coupleId,
      name: draft.name,
      color: draft.color,
      icon: draft.icon,
      mode: draft.mode,
      visibility: draft.visibility,
      initial_balance: Math.round(draft.initialBalance),
      monthly_budget: draft.monthlyBudget !== null ? Math.round(draft.monthlyBudget) : null,
      target_amount: draft.targetAmount !== null ? Math.round(draft.targetAmount) : null,
      target_date: draft.targetDate ?? null,
      sinking_template_id: draft.sinkingTemplateId ?? null,
      is_liquid_savings: draft.isLiquidSavings ?? null,
      archived: false,
      readable_uids: readableUids,
      writable_uids: writableUids,
    })
    .select('*')
    .single()
  if (error) throw error
  return mapPocketRow(data as Record<string, unknown>)
}

export async function updatePocketInSupabase(
  user: UserDoc,
  pocket: Pocket,
  updates: PocketEditableFields,
): Promise<Pocket> {
  const client = requireSupabase()
  const partnerUid = user.couple.partnerUid
  const nextVis =
    pocket.ownerUid === user.uid && updates.visibility ? updates.visibility : pocket.visibility
  const isPrivate = nextVis === 'private' || !partnerUid
  const readableUids = isPrivate ? [pocket.ownerUid] : [pocket.ownerUid, partnerUid]
  const writableUids =
    nextVis === 'shared' && partnerUid ? [pocket.ownerUid, partnerUid] : [pocket.ownerUid]

  const patch: Record<string, unknown> = {
    visibility: nextVis,
    couple_id: isPrivate ? null : user.couple.coupleId,
    readable_uids: readableUids,
    writable_uids: writableUids,
  }
  if (updates.name !== undefined) patch.name = updates.name
  if (updates.icon !== undefined) patch.icon = updates.icon
  if (updates.color !== undefined) patch.color = updates.color
  if (updates.mode !== undefined) patch.mode = updates.mode
  if (updates.initialBalance !== undefined) patch.initial_balance = Math.round(updates.initialBalance)
  if (updates.monthlyBudget !== undefined)
    patch.monthly_budget = updates.monthlyBudget !== null ? Math.round(updates.monthlyBudget) : null
  if (updates.targetAmount !== undefined)
    patch.target_amount = updates.targetAmount !== null ? Math.round(updates.targetAmount) : null
  if (updates.targetDate !== undefined) patch.target_date = updates.targetDate
  if (updates.sinkingTemplateId !== undefined) patch.sinking_template_id = updates.sinkingTemplateId
  if (updates.isLiquidSavings !== undefined) patch.is_liquid_savings = updates.isLiquidSavings

  const { data, error } = await client
    .from('pockets')
    .update(patch)
    .eq('id', pocket.id)
    .select('*')
    .single()
  if (error) throw error
  return mapPocketRow(data as Record<string, unknown>)
}

export async function archivePocketInSupabase(pocketId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('pockets').update({ archived: true }).eq('id', pocketId)
  if (error) throw error
}

export async function addTransactionInSupabase(
  user: UserDoc,
  pockets: Pocket[],
  payload: QuickLogPayload,
): Promise<Transaction[]> {
  const client = requireSupabase()
  const sourcePocket = pockets.find((p) => p.id === payload.pocketId)
  if (!sourcePocket) throw new Error('Pocket sumber tidak ditemukan')

  const txMonthKey = payload.date.slice(0, 7)
  const amountInt = Math.round(payload.amount)

  if (payload.type === 'transfer' && payload.toPocketId) {
    const destPocket = pockets.find((p) => p.id === payload.toPocketId)
    if (!destPocket) throw new Error('Pocket tujuan tidak ditemukan')

    const groupId = `grp-${crypto.randomUUID()}`
    const isCrossPrivacy =
      sourcePocket.visibility === 'private' && destPocket.visibility !== 'private'

    const { data, error } = await client
      .from('transactions')
      .insert([
        {
          pocket_id: sourcePocket.id,
          type: 'transfer',
          amount: amountInt,
          category_id: 'lainnya',
          note: payload.note || `Transfer → ${destPocket.name}`,
          date: payload.date,
          month_key: txMonthKey,
          created_by_uid: user.uid,
          created_by_name: user.profile.displayName,
          transfer_group_id: groupId,
          transfer_direction: 'out',
          counterparty_label: destPocket.name,
          readable_uids: sourcePocket.readableUids,
          writable_uids: sourcePocket.writableUids,
        },
        {
          pocket_id: destPocket.id,
          type: 'transfer',
          amount: amountInt,
          category_id: 'lainnya',
          note:
            payload.note ||
            (isCrossPrivacy
              ? `Transfer dari ${user.profile.displayName}`
              : `Transfer ← ${sourcePocket.name}`),
          date: payload.date,
          month_key: txMonthKey,
          created_by_uid: user.uid,
          created_by_name: user.profile.displayName,
          transfer_group_id: groupId,
          transfer_direction: 'in',
          counterparty_label: isCrossPrivacy
            ? `Transfer dari ${user.profile.displayName}`
            : sourcePocket.name,
          readable_uids: destPocket.readableUids,
          writable_uids: destPocket.writableUids,
        },
      ])
      .select('*')
    if (error) throw error
    return (data || []).map((row) => mapTransactionRow(row as Record<string, unknown>))
  }

  const { data, error } = await client
    .from('transactions')
    .insert({
      pocket_id: sourcePocket.id,
      type: payload.type,
      amount: amountInt,
      category_id: payload.categoryId,
      note: payload.note,
      date: payload.date,
      month_key: txMonthKey,
      created_by_uid: user.uid,
      created_by_name: user.profile.displayName,
      readable_uids: sourcePocket.readableUids,
      writable_uids: sourcePocket.writableUids,
    })
    .select('*')
    .single()
  if (error) throw error

  const created = mapTransactionRow(data as Record<string, unknown>)

  if (payload.type === 'expense' && payload.reflectionTag) {
    await setReflectionTagInSupabase(user.uid, created.id, payload.reflectionTag)
  }

  await client
    .from('users')
    .update({ last_used_pocket_id: sourcePocket.id })
    .eq('uid', user.uid)

  return [created]
}

export async function updateTransactionInSupabase(
  user: UserDoc,
  pockets: Pocket[],
  existingTx: Transaction,
  payload: QuickLogPayload,
): Promise<void> {
  const client = requireSupabase()
  const monthKeyNext = payload.date.slice(0, 7)
  const amountInt = Math.round(payload.amount)

  if (existingTx.transferGroupId) {
    const { error } = await client
      .from('transactions')
      .update({
        amount: amountInt,
        note: payload.note || existingTx.note,
        date: payload.date,
        month_key: monthKeyNext,
      })
      .eq('transfer_group_id', existingTx.transferGroupId)
    if (error) throw error
    return
  }

  const targetPocket = pockets.find((p) => p.id === payload.pocketId)
  const { error } = await client
    .from('transactions')
    .update({
      type: payload.type,
      amount: amountInt,
      category_id: payload.categoryId,
      note: payload.note,
      date: payload.date,
      month_key: monthKeyNext,
      pocket_id: targetPocket ? targetPocket.id : existingTx.pocketId,
      readable_uids: targetPocket ? targetPocket.readableUids : existingTx.readableUids,
      writable_uids: targetPocket ? targetPocket.writableUids : existingTx.writableUids,
    })
    .eq('id', existingTx.id)
  if (error) throw error

  if (payload.type === 'expense' && existingTx.createdByUid === user.uid) {
    if (payload.reflectionTag) {
      await setReflectionTagInSupabase(user.uid, existingTx.id, payload.reflectionTag)
    } else {
      await deleteReflectionTagInSupabase(user.uid, existingTx.id)
    }
  }
}

export async function deleteTransactionInSupabase(tx: Transaction): Promise<void> {
  const client = requireSupabase()
  if (tx.transferGroupId) {
    const { error } = await client
      .from('transactions')
      .delete()
      .eq('transfer_group_id', tx.transferGroupId)
    if (error) throw error
    return
  }
  const { error } = await client.from('transactions').delete().eq('id', tx.id)
  if (error) throw error
}

export async function createCategoryInSupabase(
  user: UserDoc,
  draft: { label: string; emoji: string; color: string },
): Promise<Category> {
  const client = requireSupabase()
  const partnerUid = user.couple.partnerUid
  const readableUids = partnerUid ? [user.uid, partnerUid] : [user.uid]

  const { data, error } = await client
    .from('categories')
    .insert({
      owner_uid: user.uid,
      couple_id: user.couple.coupleId ?? null,
      emoji: draft.emoji,
      label_id: draft.label,
      label_en: draft.label,
      color: draft.color,
      is_custom: true,
      readable_uids: readableUids,
    })
    .select('*')
    .single()
  if (error) throw error
  return mapCategoryRow(data as Record<string, unknown>)
}

export async function deleteCategoryInSupabase(catId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('categories').delete().eq('id', catId)
  if (error) throw error
}

export async function setReflectionTagInSupabase(
  uid: string,
  txId: string,
  tag: ReflectionTag,
): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('reflections').upsert(
    {
      user_id: uid,
      transaction_id: txId,
      tag,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,transaction_id' },
  )
  if (error) throw error
}

export async function deleteReflectionTagInSupabase(uid: string, txId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client
    .from('reflections')
    .delete()
    .eq('user_id', uid)
    .eq('transaction_id', txId)
  if (error) throw error
}

export async function savePaydayConfigInSupabase(
  uid: string,
  config: PaydayConfig,
): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('payday_configs').upsert(
    {
      user_id: uid,
      source_pocket_id: config.sourcePocketId || null,
      last_payday_month_key: config.lastPaydayMonthKey ?? null,
      allocations: config.allocations,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )
  if (error) throw error
}

export async function executePaydaySplitInSupabase(
  user: UserDoc,
  pockets: Pocket[],
  payload: ExecutePaydaySplitPayload,
): Promise<void> {
  const client = requireSupabase()
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(payload.date)) {
    throw new Error('Format tanggal tidak valid (YYYY-MM-DD)')
  }

  const salaryAmount = Math.round(payload.salaryAmount)
  if (!Number.isFinite(salaryAmount) || salaryAmount <= 0) {
    throw new Error('Nominal gaji harus lebih dari 0')
  }

  const allocCheck = validatePaydayAllocations(payload.allocations)
  if (!allocCheck.valid) {
    throw new Error(`Alokasi gajian tidak valid: ${allocCheck.error}`)
  }

  const sourcePocket = pockets.find((p) => p.id === payload.sourcePocketId)
  if (!sourcePocket || sourcePocket.archived || !sourcePocket.writableUids.includes(user.uid)) {
    throw new Error('Pocket sumber tidak valid atau tidak bisa ditulis')
  }

  for (const alloc of payload.allocations) {
    if (alloc.pct > 0) {
      const destPocket = pockets.find((p) => p.id === alloc.pocketId)
      if (!destPocket || destPocket.archived || !destPocket.writableUids.includes(user.uid)) {
        throw new Error(`Pocket tujuan tidak bisa ditulis: ${alloc.pocketId}`)
      }
    }
  }

  const splits = computePaydaySplits(salaryAmount, payload.allocations)
  const monthKey = payload.date.slice(0, 7)
  const rows: Array<Record<string, unknown>> = []

  if (payload.recordSalaryIncome) {
    rows.push({
      pocket_id: sourcePocket.id,
      type: 'income',
      amount: salaryAmount,
      category_id: 'gaji',
      note: (payload.note?.trim() || 'Ritual Gajian').slice(0, 300),
      date: payload.date,
      month_key: monthKey,
      created_by_uid: user.uid,
      created_by_name: user.profile.displayName,
      readable_uids: sourcePocket.readableUids,
      writable_uids: sourcePocket.writableUids,
    })
  }

  for (const item of splits) {
    if (item.amount <= 0 || item.pocketId === sourcePocket.id) continue
    const destPocket = pockets.find((p) => p.id === item.pocketId)
    if (!destPocket) continue

    const groupId = `grp-payday-${crypto.randomUUID()}`
    const isCrossPrivacy =
      sourcePocket.visibility === 'private' && destPocket.visibility !== 'private'

    rows.push(
      {
        pocket_id: sourcePocket.id,
        type: 'transfer',
        amount: Math.round(item.amount),
        category_id: 'lainnya',
        note: `Ritual Gajian → ${destPocket.name}`.slice(0, 300),
        date: payload.date,
        month_key: monthKey,
        created_by_uid: user.uid,
        created_by_name: user.profile.displayName,
        transfer_group_id: groupId,
        transfer_direction: 'out',
        counterparty_label: destPocket.name,
        readable_uids: sourcePocket.readableUids,
        writable_uids: sourcePocket.writableUids,
      },
      {
        pocket_id: destPocket.id,
        type: 'transfer',
        amount: Math.round(item.amount),
        category_id: 'lainnya',
        note: (isCrossPrivacy
          ? `Transfer dari ${user.profile.displayName}`
          : `Ritual Gajian ← ${sourcePocket.name}`
        ).slice(0, 300),
        date: payload.date,
        month_key: monthKey,
        created_by_uid: user.uid,
        created_by_name: user.profile.displayName,
        transfer_group_id: groupId,
        transfer_direction: 'in',
        counterparty_label: isCrossPrivacy
          ? `Transfer dari ${user.profile.displayName}`
          : sourcePocket.name,
        readable_uids: destPocket.readableUids,
        writable_uids: destPocket.writableUids,
      },
    )
  }

  if (rows.length > 0) {
    const { error } = await client.from('transactions').insert(rows)
    if (error) throw error
  }

  await savePaydayConfigInSupabase(user.uid, {
    sourcePocketId: sourcePocket.id,
    lastPaydayMonthKey: getPaydayCycleKey(payload.date),
    allocations: payload.allocations.map((a) => ({
      id: a.id,
      label: a.label,
      pct: a.pct,
      pocketId: a.pocketId,
    })),
  })

  await client
    .from('users')
    .update({ last_used_pocket_id: sourcePocket.id })
    .eq('uid', user.uid)
}
