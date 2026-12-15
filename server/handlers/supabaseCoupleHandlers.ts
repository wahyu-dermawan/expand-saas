import { randomInt } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getWibYear } from '../lib/billingUtils.js'
import { HttpError } from '../lib/http.js'

const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const INVITE_CODE_LENGTH = 6
const INVITE_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
const INVITE_TTL_MS = 24 * 60 * 60 * 1000
const MAX_PAIRS_PER_YEAR = 2

function generateInviteCode(): string {
  let out = ''
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    out += INVITE_CODE_ALPHABET[randomInt(0, INVITE_CODE_ALPHABET.length)]
  }
  return out
}

function toEpochMs(iso: unknown): number | null {
  if (typeof iso !== 'string' || !iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

function resolvePairCount(row: Record<string, unknown>, currentYear: number): number {
  const raw = typeof row.pair_count_this_year === 'number' ? row.pair_count_this_year : 0
  if (typeof row.pair_count_year === 'number' && row.pair_count_year !== currentYear) {
    return 0
  }
  return raw
}

function getOwnActiveProFromRow(
  row: Record<string, unknown>,
  nowMs: number,
): { active: boolean; expiresAt: number | null } {
  const plan = typeof row.billing_plan === 'string' ? row.billing_plan : 'free'
  const status = typeof row.billing_status === 'string' ? row.billing_status : 'none'
  const expMs = toEpochMs(row.pro_expires_at)

  if (plan === 'pro_lifetime' && status === 'active') {
    return { active: true, expiresAt: null }
  }
  if (
    (plan === 'pro_monthly' || plan === 'pro_annual') &&
    status === 'active' &&
    (expMs === null || expMs > nowMs)
  ) {
    return { active: true, expiresAt: expMs }
  }
  return { active: false, expiresAt: null }
}

export async function createCoupleInviteSupabase(params: {
  client: SupabaseClient
  uid: string
  callerName?: string
  callerEmail?: string
  now?: number
}): Promise<{ code: string; expiresAt: number }> {
  const { client, uid, callerName, callerEmail } = params
  const now = params.now ?? Date.now()
  const currentYear = getWibYear(now)

  const { data: userRow, error: userErr } = await client
    .from('users')
    .select('*')
    .eq('uid', uid)
    .maybeSingle()

  if (userErr) throw new HttpError(500, 'db_error', userErr.message)
  if (!userRow) throw new HttpError(404, 'user_not_found', 'User account not found')

  const u = userRow as Record<string, unknown>
  if (u.couple_id) {
    throw new HttpError(409, 'already_paired', 'Account is already paired with a partner')
  }

  if (resolvePairCount(u, currentYear) >= MAX_PAIRS_PER_YEAR) {
    throw new HttpError(
      429,
      'annual_pair_limit_reached',
      'Annual couple pairing limit (2 per year) reached',
    )
  }

  const inviterName =
    (typeof u.display_name === 'string' && u.display_name.trim()) ||
    callerName?.trim() ||
    callerEmail?.trim() ||
    'Pasangan'
  const expiresAt = now + INVITE_TTL_MS

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateInviteCode()
    const { error: insErr } = await client.from('couple_invites').insert({
      code,
      inviter_uid: uid,
      inviter_name: inviterName,
      status: 'pending',
      expires_at: new Date(expiresAt).toISOString(),
    })

    if (!insErr) {
      return { code, expiresAt }
    }
    // Retry only on unique constraint violation (23505)
    if (insErr.code !== '23505') {
      throw new HttpError(500, 'db_error', insErr.message)
    }
  }

  throw new HttpError(500, 'invite_generation_failed', 'Failed to allocate unique invite code')
}

export async function acceptCoupleInviteSupabase(params: {
  client: SupabaseClient
  uid: string
  code: unknown
  callerName?: string
  callerEmail?: string
  now?: number
}): Promise<{
  ok: true
  coupleId: string
  partnerUid: string
  partnerName: string
  inheritedPro: boolean
  inheritedProExpiresAt: number | null
}> {
  const { client, uid, callerName, callerEmail } = params
  const now = params.now ?? Date.now()
  const currentYear = getWibYear(now)

  const normalizedCode = typeof params.code === 'string' ? params.code.trim().toUpperCase() : ''
  if (!INVITE_CODE_REGEX.test(normalizedCode)) {
    throw new HttpError(
      400,
      'invalid_code_format',
      'Invite code must be 6 characters from [ABCDEFGHJKLMNPQRSTUVWXYZ23456789]',
    )
  }

  const { data: inviteRow, error: invErr } = await client
    .from('couple_invites')
    .select('*')
    .eq('code', normalizedCode)
    .maybeSingle()

  if (invErr) throw new HttpError(500, 'db_error', invErr.message)
  if (!inviteRow) throw new HttpError(404, 'invite_not_found', 'Invite code not found')

  const inv = inviteRow as Record<string, unknown>
  if (inv.status !== 'pending' || inv.used_by) {
    throw new HttpError(409, 'invite_already_used', 'Invite code has already been used')
  }

  const expiresMs = toEpochMs(inv.expires_at)
  if (expiresMs !== null && expiresMs <= now) {
    throw new HttpError(410, 'invite_expired', 'Invite code has expired')
  }

  const creatorUid = String(inv.inviter_uid || '')
  if (!creatorUid || creatorUid === uid) {
    throw new HttpError(409, 'self_redeem_not_allowed', 'Cannot accept your own invite code')
  }

  const { data: usersRows, error: usersErr } = await client
    .from('users')
    .select('*')
    .in('uid', [creatorUid, uid])

  if (usersErr) throw new HttpError(500, 'db_error', usersErr.message)
  const creatorRow = (usersRows || []).find((r) => (r as Record<string, unknown>).uid === creatorUid) as
    | Record<string, unknown>
    | undefined
  const acceptorRow = (usersRows || []).find((r) => (r as Record<string, unknown>).uid === uid) as
    | Record<string, unknown>
    | undefined

  if (!creatorRow || !acceptorRow) {
    throw new HttpError(404, 'user_not_found', 'One of the user accounts does not exist')
  }

  if (creatorRow.couple_id || acceptorRow.couple_id) {
    throw new HttpError(409, 'already_paired', 'One of the accounts is already paired')
  }

  const creatorPairCount = resolvePairCount(creatorRow, currentYear)
  const acceptorPairCount = resolvePairCount(acceptorRow, currentYear)
  if (creatorPairCount >= MAX_PAIRS_PER_YEAR || acceptorPairCount >= MAX_PAIRS_PER_YEAR) {
    throw new HttpError(
      429,
      'annual_pair_limit_reached',
      'Annual couple pairing limit (2 per year) reached',
    )
  }

  const creatorName =
    (typeof creatorRow.display_name === 'string' && creatorRow.display_name.trim()) ||
    (typeof inv.inviter_name === 'string' && inv.inviter_name.trim()) ||
    'Pasangan'
  const acceptorName =
    (typeof acceptorRow.display_name === 'string' && acceptorRow.display_name.trim()) ||
    callerName?.trim() ||
    callerEmail?.trim() ||
    'Pasangan'

  const creatorPro = getOwnActiveProFromRow(creatorRow, now)
  const acceptorPro = getOwnActiveProFromRow(acceptorRow, now)

  const creatorInheritedPro = !creatorPro.active && acceptorPro.active
  const creatorInheritedExpiresAt = creatorInheritedPro ? acceptorPro.expiresAt : null
  const acceptorInheritedPro = !acceptorPro.active && creatorPro.active
  const acceptorInheritedExpiresAt = acceptorInheritedPro ? creatorPro.expiresAt : null

  // Atomically mark invite accepted first to prevent double redemption
  const { data: claimedInvite, error: claimErr } = await client
    .from('couple_invites')
    .update({ status: 'accepted', used_by: uid })
    .eq('code', normalizedCode)
    .eq('status', 'pending')
    .select('code')
    .maybeSingle()

  if (claimErr || !claimedInvite) {
    throw new HttpError(409, 'invite_already_used', 'Invite code has already been used')
  }

  const { data: coupleRow, error: coupleErr } = await client
    .from('couples')
    .insert({
      member_a: creatorUid,
      member_b: uid,
      status: 'active',
    })
    .select('id')
    .single()

  if (coupleErr || !coupleRow) {
    throw new HttpError(500, 'db_error', coupleErr?.message || 'Failed to create couple')
  }

  const coupleId = String((coupleRow as Record<string, unknown>).id)
  const nowIso = new Date(now).toISOString()

  await Promise.all([
    client
      .from('users')
      .update({
        couple_id: coupleId,
        partner_uid: uid,
        partner_name: acceptorName,
        inherited_pro: creatorInheritedPro,
        inherited_pro_expires_at:
          creatorInheritedExpiresAt !== null
            ? new Date(creatorInheritedExpiresAt).toISOString()
            : null,
        pair_count_this_year: creatorPairCount + 1,
        pair_count_year: currentYear,
        updated_at: nowIso,
      })
      .eq('uid', creatorUid),
    client
      .from('users')
      .update({
        couple_id: coupleId,
        partner_uid: creatorUid,
        partner_name: creatorName,
        inherited_pro: acceptorInheritedPro,
        inherited_pro_expires_at:
          acceptorInheritedExpiresAt !== null
            ? new Date(acceptorInheritedExpiresAt).toISOString()
            : null,
        pair_count_this_year: acceptorPairCount + 1,
        pair_count_year: currentYear,
        updated_at: nowIso,
      })
      .eq('uid', uid),
  ])

  return {
    ok: true,
    coupleId,
    partnerUid: creatorUid,
    partnerName: creatorName,
    inheritedPro: acceptorInheritedPro,
    inheritedProExpiresAt: acceptorInheritedExpiresAt,
  }
}

export async function unpairCoupleSupabase(params: {
  client: SupabaseClient
  uid: string
  now?: number
}): Promise<{ ok: true; archivedCoupleId: string; unsharedPocketsCount: number }> {
  const { client, uid } = params
  const now = params.now ?? Date.now()
  const nowIso = new Date(now).toISOString()

  const { data: callerRow, error: callerErr } = await client
    .from('users')
    .select('*')
    .eq('uid', uid)
    .maybeSingle()

  if (callerErr) throw new HttpError(500, 'db_error', callerErr.message)
  if (!callerRow) throw new HttpError(404, 'user_not_found', 'User account not found')

  const caller = callerRow as Record<string, unknown>
  const coupleId = typeof caller.couple_id === 'string' ? caller.couple_id : null
  if (!coupleId) {
    throw new HttpError(409, 'not_paired', 'Account is not currently paired')
  }

  const { data: coupleRow } = await client
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .maybeSingle()

  const couple = (coupleRow as Record<string, unknown> | null) ?? {}
  const memberUids = Array.from(
    new Set(
      [
        uid,
        typeof caller.partner_uid === 'string' ? caller.partner_uid : null,
        typeof couple.member_a === 'string' ? couple.member_a : null,
        typeof couple.member_b === 'string' ? couple.member_b : null,
      ].filter((v): v is string => Boolean(v)),
    ),
  )

  // Archive couple record
  await client
    .from('couples')
    .update({ status: 'archived', archived_at: nowIso })
    .eq('id', coupleId)

  // Clear couple link & inherited_pro for both members
  await client
    .from('users')
    .update({
      couple_id: null,
      partner_uid: null,
      partner_name: null,
      inherited_pro: false,
      inherited_pro_expires_at: null,
      last_unpaired_at: nowIso,
      updated_at: nowIso,
    })
    .in('uid', memberUids)

  // Isolate pockets: revert all couple/non-private pockets back to owner-only private
  const { data: memberPockets } = await client
    .from('pockets')
    .select('id, owner_uid, couple_id, visibility, archived, readable_uids, writable_uids')
    .in('owner_uid', memberUids)

  const pocketsList = (memberPockets || []) as Array<Record<string, unknown>>
  const fallbackPocketByUid = new Map<string, string>()
  for (const mUid of memberUids) {
    const own = pocketsList.filter((p) => p.owner_uid === mUid)
    const active = own.find((p) => !p.archived)
    const fallback = active ?? own[0]
    if (fallback && typeof fallback.id === 'string') {
      fallbackPocketByUid.set(mUid, fallback.id)
    }
  }

  let unsharedPocketsCount = 0
  const pocketOwnerById = new Map<string, string>()
  for (const p of pocketsList) {
    const pId = String(p.id)
    const ownerUid = String(p.owner_uid)
    pocketOwnerById.set(pId, ownerUid)
    const readable = Array.isArray(p.readable_uids) ? p.readable_uids : []
    const writable = Array.isArray(p.writable_uids) ? p.writable_uids : []
    if (
      p.couple_id === coupleId ||
      p.visibility !== 'private' ||
      readable.length > 1 ||
      writable.length > 1
    ) {
      unsharedPocketsCount++
      await client
        .from('pockets')
        .update({
          couple_id: null,
          visibility: 'private',
          readable_uids: [ownerUid],
          writable_uids: [ownerUid],
          updated_at: nowIso,
        })
        .eq('id', pId)
    }
  }

  // Isolate transactions created by members: shrink ACLs to creator only & remap partner-owned pockets
  const { data: memberTxs } = await client
    .from('transactions')
    .select('id, pocket_id, created_by_uid, readable_uids, writable_uids')
    .in('created_by_uid', memberUids)

  for (const tx of (memberTxs || []) as Array<Record<string, unknown>>) {
    const readable = Array.isArray(tx.readable_uids) ? tx.readable_uids : []
    const writable = Array.isArray(tx.writable_uids) ? tx.writable_uids : []
    if (readable.length <= 1 && writable.length <= 1) continue

    const creator = String(tx.created_by_uid)
    const patch: Record<string, unknown> = {
      readable_uids: [creator],
      writable_uids: [creator],
      updated_at: nowIso,
    }
    const pocketId = String(tx.pocket_id || '')
    const pocketOwner = pocketOwnerById.get(pocketId)
    if (pocketOwner && pocketOwner !== creator) {
      const fallbackId = fallbackPocketByUid.get(creator)
      if (fallbackId) {
        patch.pocket_id = fallbackId
      }
    }
    await client.from('transactions').update(patch).eq('id', String(tx.id))
  }

  // Isolate custom categories
  const { data: memberCats } = await client
    .from('categories')
    .select('id, owner_uid, couple_id, readable_uids')
    .in('owner_uid', memberUids)

  for (const c of (memberCats || []) as Array<Record<string, unknown>>) {
    const readable = Array.isArray(c.readable_uids) ? c.readable_uids : []
    if (c.couple_id === coupleId || readable.length > 1) {
      const ownerUid = String(c.owner_uid)
      await client
        .from('categories')
        .update({ couple_id: null, readable_uids: [ownerUid] })
        .eq('id', String(c.id))
    }
  }

  return {
    ok: true,
    archivedCoupleId: coupleId,
    unsharedPocketsCount,
  }
}
