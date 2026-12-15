import { randomInt } from 'node:crypto'
import {
  asAdminDb,
  asDocSnapshot,
  type AdminDbLike,
  type DocRefLike,
  type HandlerDeps,
} from '../lib/adminTypes.js'
import { getOwnActivePro, getWibYear } from '../lib/billingUtils.js'
import { getAdminDb, verifyBearerToken } from '../lib/firebaseAdmin.js'
import {
  getSupabaseAdmin,
  isSupabaseAdminConfigured,
  verifySupabaseBearerToken,
} from '../lib/supabaseAdmin.js'
import {
  acceptCoupleInviteSupabase,
  createCoupleInviteSupabase,
  unpairCoupleSupabase,
} from './supabaseCoupleHandlers.js'
import {
  applyCors,
  handleApiError,
  HttpError,
  parseJsonBody,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../lib/http.js'

const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const INVITE_CODE_LENGTH = 6
const INVITE_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
const INVITE_TTL_MS = 24 * 60 * 60 * 1000
const MAX_PAIRS_PER_YEAR = 2
const MAX_BATCH_OPS = 450

function generateInviteCode(): string {
  let out = ''
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    out += INVITE_CODE_ALPHABET[randomInt(0, INVITE_CODE_ALPHABET.length)]
  }
  return out
}

function getCoupleMap(userData: Record<string, unknown> | undefined): Record<string, unknown> {
  if (userData?.couple && typeof userData.couple === 'object') {
    return userData.couple as Record<string, unknown>
  }
  return {}
}

function getDisplayName(
  userData: Record<string, unknown> | undefined,
  fallback?: string,
): string {
  const profile =
    userData?.profile && typeof userData.profile === 'object'
      ? (userData.profile as Record<string, unknown>)
      : undefined
  if (typeof profile?.displayName === 'string' && profile.displayName.trim()) {
    return profile.displayName.trim()
  }
  if (fallback && fallback.trim()) {
    return fallback.trim()
  }
  if (typeof profile?.email === 'string' && profile.email.trim()) {
    return profile.email.trim()
  }
  return 'Pasangan'
}

function resolveEffectivePairCount(coupleMap: Record<string, unknown>, currentWibYear: number): number {
  const rawCount =
    typeof coupleMap.pairCountThisYear === 'number' && Number.isFinite(coupleMap.pairCountThisYear)
      ? coupleMap.pairCountThisYear
      : 0
  if (typeof coupleMap.pairCountYear === 'number' && coupleMap.pairCountYear !== currentWibYear) {
    return 0
  }
  return rawCount
}

interface BatchOp {
  ref: DocRefLike
  data: Record<string, unknown>
}

async function commitUpdatesInChunks(db: AdminDbLike, ops: BatchOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const slice = ops.slice(i, i + MAX_BATCH_OPS)
    const batch = db.batch()
    for (const op of slice) {
      batch.update(op.ref, op.data)
    }
    await batch.commit()
  }
}

export async function createCoupleInvite(params: {
  db: AdminDbLike
  uid: string
  callerName?: string
  callerEmail?: string
  now?: number
}): Promise<{ code: string; expiresAt: number }> {
  const { db, uid, callerName, callerEmail } = params
  const now = params.now ?? Date.now()
  const currentYear = getWibYear(now)

  const userRef = db.collection('users').doc(uid)
  const userSnap = await userRef.get()
  if (!userSnap.exists) {
    throw new HttpError(404, 'user_not_found', 'User account not found')
  }
  const userData = userSnap.data()
  const coupleMap = getCoupleMap(userData)

  if (coupleMap.coupleId) {
    throw new HttpError(409, 'already_paired', 'Account is already paired with a partner')
  }

  const pairCount = resolveEffectivePairCount(coupleMap, currentYear)
  if (pairCount >= MAX_PAIRS_PER_YEAR) {
    throw new HttpError(
      429,
      'annual_pair_limit_reached',
      'Annual couple pairing limit (2 per year) reached',
    )
  }

  const creatorName = getDisplayName(userData, callerName ?? callerEmail)
  const expiresAt = now + INVITE_TTL_MS

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateInviteCode()
    const inviteRef = db.collection('coupleInvites').doc(candidate)

    const created = await db.runTransaction(async (tx) => {
      const existing = asDocSnapshot(await tx.get(inviteRef))
      if (existing.exists) {
        return false
      }
      tx.set(inviteRef, {
        code: candidate,
        creatorUid: uid,
        inviterUid: uid,
        creatorName,
        createdAt: now,
        expiresAt,
        used: false,
        usedAt: null,
        usedByUid: null,
        coupleId: null,
      })
      return true
    })

    if (created) {
      return { code: candidate, expiresAt }
    }
  }

  throw new HttpError(500, 'invite_generation_failed', 'Failed to allocate unique invite code')
}

export async function acceptCoupleInvite(params: {
  db: AdminDbLike
  uid: string
  code: unknown
  callerName?: string
  callerEmail?: string
  now?: number
}): Promise<{
  coupleId: string
  partnerUid: string
  partnerName: string
  inheritedPro: boolean
  inheritedProExpiresAt: number | null
}> {
  const { db, uid, callerName, callerEmail } = params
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

  const inviteRef = db.collection('coupleInvites').doc(normalizedCode)
  const acceptorRef = db.collection('users').doc(uid)

  return db.runTransaction(async (tx) => {
    const inviteSnap = asDocSnapshot(await tx.get(inviteRef))
    if (!inviteSnap.exists) {
      throw new HttpError(404, 'invite_not_found', 'Invite code not found')
    }
    const invite = inviteSnap.data() ?? {}
    const creatorUid =
      typeof invite.creatorUid === 'string'
        ? invite.creatorUid
        : typeof invite.inviterUid === 'string'
          ? invite.inviterUid
          : ''

    if (invite.used === true || invite.usedAt != null) {
      throw new HttpError(409, 'invite_already_used', 'Invite code has already been used')
    }
    if (typeof invite.expiresAt === 'number' && invite.expiresAt <= now) {
      throw new HttpError(410, 'invite_expired', 'Invite code has expired')
    }
    if (!creatorUid || creatorUid === uid) {
      throw new HttpError(409, 'self_redeem_not_allowed', 'Cannot accept your own invite code')
    }

    const creatorRef = db.collection('users').doc(creatorUid)
    const creatorSnap = asDocSnapshot(await tx.get(creatorRef))
    const acceptorSnap = asDocSnapshot(await tx.get(acceptorRef))

    if (!creatorSnap.exists || !acceptorSnap.exists) {
      throw new HttpError(404, 'user_not_found', 'One of the user accounts does not exist')
    }

    const creatorData = creatorSnap.data() ?? {}
    const acceptorData = acceptorSnap.data() ?? {}
    const creatorCouple = getCoupleMap(creatorData)
    const acceptorCouple = getCoupleMap(acceptorData)

    if (creatorCouple.coupleId || acceptorCouple.coupleId) {
      throw new HttpError(409, 'already_paired', 'One of the accounts is already paired')
    }

    const creatorPairCount = resolveEffectivePairCount(creatorCouple, currentYear)
    const acceptorPairCount = resolveEffectivePairCount(acceptorCouple, currentYear)
    if (creatorPairCount >= MAX_PAIRS_PER_YEAR || acceptorPairCount >= MAX_PAIRS_PER_YEAR) {
      throw new HttpError(
        429,
        'annual_pair_limit_reached',
        'Annual couple pairing limit (2 per year) reached',
      )
    }

    const creatorName = getDisplayName(
      creatorData,
      typeof invite.creatorName === 'string' ? invite.creatorName : undefined,
    )
    const acceptorName = getDisplayName(acceptorData, callerName ?? callerEmail)

    const creatorPro = getOwnActivePro(creatorData, now)
    const acceptorPro = getOwnActivePro(acceptorData, now)

    const creatorInheritedPro = !creatorPro.active && acceptorPro.active
    const creatorInheritedExpiresAt = creatorInheritedPro ? acceptorPro.expiresAt : null
    const acceptorInheritedPro = !acceptorPro.active && creatorPro.active
    const acceptorInheritedExpiresAt = acceptorInheritedPro ? creatorPro.expiresAt : null

    const coupleRef = db.collection('couples').doc()
    const coupleId = coupleRef.id

    tx.set(coupleRef, {
      id: coupleId,
      memberUids: [creatorUid, uid],
      uids: [creatorUid, uid],
      status: 'active',
      createdAt: now,
      createdByUid: creatorUid,
      archivedAt: null,
      snapshot: null,
    })

    tx.update(inviteRef, {
      used: true,
      usedAt: now,
      usedByUid: uid,
      coupleId,
    })

    tx.update(creatorRef, {
      couple: {
        coupleId,
        partnerUid: uid,
        partnerName: acceptorName,
        inheritedPro: creatorInheritedPro,
        inheritedProExpiresAt: creatorInheritedExpiresAt,
        lastUnpairedAt: creatorCouple.lastUnpairedAt ?? null,
        pairCountThisYear: creatorPairCount + 1,
        pairCountYear: currentYear,
      },
    })

    tx.update(acceptorRef, {
      couple: {
        coupleId,
        partnerUid: creatorUid,
        partnerName: creatorName,
        inheritedPro: acceptorInheritedPro,
        inheritedProExpiresAt: acceptorInheritedExpiresAt,
        lastUnpairedAt: acceptorCouple.lastUnpairedAt ?? null,
        pairCountThisYear: acceptorPairCount + 1,
        pairCountYear: currentYear,
      },
    })

    return {
      coupleId,
      partnerUid: creatorUid,
      partnerName: creatorName,
      inheritedPro: acceptorInheritedPro,
      inheritedProExpiresAt: acceptorInheritedExpiresAt,
    }
  })
}

export async function unpairCouple(params: {
  db: AdminDbLike
  uid: string
  now?: number
}): Promise<{ ok: true; archivedCoupleId: string; unsharedPocketsCount: number }> {
  const { db, uid } = params
  const now = params.now ?? Date.now()

  const callerRef = db.collection('users').doc(uid)
  const callerSnap = await callerRef.get()
  if (!callerSnap.exists) {
    throw new HttpError(404, 'user_not_found', 'User account not found')
  }
  const callerData = callerSnap.data() ?? {}
  const callerCouple = getCoupleMap(callerData)
  const coupleId = typeof callerCouple.coupleId === 'string' ? callerCouple.coupleId : null
  if (!coupleId) {
    throw new HttpError(409, 'not_paired', 'Account is not currently paired')
  }

  const coupleRef = db.collection('couples').doc(coupleId)
  const coupleSnap = await coupleRef.get()
  const coupleData = coupleSnap.exists ? coupleSnap.data() ?? {} : {}

  const partnerUidFromUser =
    typeof callerCouple.partnerUid === 'string' ? callerCouple.partnerUid : null
  const coupleMembers = Array.isArray(coupleData.memberUids)
    ? coupleData.memberUids.filter((v): v is string => typeof v === 'string')
    : Array.isArray(coupleData.uids)
      ? coupleData.uids.filter((v): v is string => typeof v === 'string')
      : []

  const memberUids = Array.from(
    new Set([uid, ...(partnerUidFromUser ? [partnerUidFromUser] : []), ...coupleMembers]),
  )

  const memberUserDocs = new Map<string, Record<string, unknown>>()
  const memberNames: Record<string, string> = {}
  for (const mUid of memberUids) {
    if (mUid === uid) {
      memberUserDocs.set(mUid, callerData)
      memberNames[mUid] = getDisplayName(callerData)
      continue
    }
    const snap = await db.collection('users').doc(mUid).get()
    if (snap.exists) {
      const data = snap.data() ?? {}
      memberUserDocs.set(mUid, data)
      memberNames[mUid] = getDisplayName(data)
    }
  }

  // Collect all pockets visible to any couple member or linked to coupleId
  const allPockets = new Map<string, { ref: DocRefLike; data: Record<string, unknown> }>()
  const byCouplePockets = await db.collection('pockets').where('coupleId', '==', coupleId).get()
  for (const doc of byCouplePockets.docs) {
    allPockets.set(doc.id, { ref: doc.ref, data: doc.data() })
  }
  for (const mUid of memberUids) {
    const snap = await db.collection('pockets').where('readableUids', 'array-contains', mUid).get()
    for (const doc of snap.docs) {
      allPockets.set(doc.id, { ref: doc.ref, data: doc.data() })
    }
  }

  // Determine each member's fallback Dompet Utama pocket for remapping partner-pocket transactions
  const fallbackPocketByUid = new Map<string, string>()
  for (const mUid of memberUids) {
    const ownPockets = Array.from(allPockets.entries())
      .filter(([, p]) => p.data.ownerUid === mUid)
      .map(([id, p]) => ({ id, data: p.data }))
    const mainId = `pocket-main-${mUid.slice(0, 8)}`
    const mainPocket = ownPockets.find((p) => p.id === mainId && !p.data.archived)
    const firstActive = ownPockets.find((p) => !p.data.archived)
    const fallback = mainPocket ?? firstActive ?? ownPockets[0]
    if (fallback) {
      fallbackPocketByUid.set(mUid, fallback.id)
    }
  }

  const affectedPockets: Array<{ ref: DocRefLike; data: Record<string, unknown> }> = []
  let unsharedPocketsCount = 0
  for (const entry of allPockets.values()) {
    const d = entry.data
    const readable = Array.isArray(d.readableUids) ? d.readableUids : []
    const writable = Array.isArray(d.writableUids) ? d.writableUids : []
    const isSharedLike =
      d.coupleId === coupleId ||
      d.visibility !== 'private' ||
      readable.length > 1 ||
      writable.length > 1
    if (isSharedLike) {
      affectedPockets.push(entry)
      unsharedPocketsCount++
    }
  }

  // Collect affected transactions
  const allTxs = new Map<string, { ref: DocRefLike; data: Record<string, unknown> }>()
  for (const mUid of memberUids) {
    const snap = await db
      .collection('transactions')
      .where('readableUids', 'array-contains', mUid)
      .get()
    for (const doc of snap.docs) {
      allTxs.set(doc.id, { ref: doc.ref, data: doc.data() })
    }
  }

  const affectedTxs: Array<{ ref: DocRefLike; data: Record<string, unknown> }> = []
  for (const entry of allTxs.values()) {
    const d = entry.data
    const readable = Array.isArray(d.readableUids) ? d.readableUids : []
    const writable = Array.isArray(d.writableUids) ? d.writableUids : []
    if (readable.length > 1 || writable.length > 1) {
      affectedTxs.push(entry)
    }
  }

  // Collect affected custom categories
  const allCats = new Map<string, { ref: DocRefLike; data: Record<string, unknown> }>()
  const byCoupleCats = await db.collection('categories').where('coupleId', '==', coupleId).get()
  for (const doc of byCoupleCats.docs) {
    allCats.set(doc.id, { ref: doc.ref, data: doc.data() })
  }
  for (const mUid of memberUids) {
    const snap = await db.collection('categories').where('readableUids', 'array-contains', mUid).get()
    for (const doc of snap.docs) {
      allCats.set(doc.id, { ref: doc.ref, data: doc.data() })
    }
  }

  const affectedCats: Array<{ ref: DocRefLike; data: Record<string, unknown> }> = []
  for (const entry of allCats.values()) {
    const d = entry.data
    const readable = Array.isArray(d.readableUids) ? d.readableUids : []
    if (d.coupleId === coupleId || readable.length > 1) {
      affectedCats.push(entry)
    }
  }

  // Step A: Atomic transaction to archive couple snapshot & clear both users' couple state
  await db.runTransaction(async (tx) => {
    const snaps = new Map<string, Record<string, unknown>>()
    for (const mUid of memberUids) {
      const s = asDocSnapshot(await tx.get(db.collection('users').doc(mUid)))
      if (s.exists) {
        snaps.set(mUid, s.data() ?? {})
      }
    }

    const cSnap = asDocSnapshot(await tx.get(coupleRef))
    const archivedPayload = {
      id: coupleId,
      memberUids,
      uids: memberUids,
      status: 'archived',
      createdAt:
        typeof coupleData.createdAt === 'number' ? coupleData.createdAt : now,
      createdByUid:
        typeof coupleData.createdByUid === 'string' ? coupleData.createdByUid : uid,
      archivedAt: now,
      archivedByUid: uid,
      snapshot: {
        endedAt: now,
        endedByUid: uid,
        memberUids,
        memberNames,
        unsharedPocketsCount,
        unsharedTransactionsCount: affectedTxs.length,
        unsharedCategoriesCount: affectedCats.length,
      },
    }

    if (cSnap.exists) {
      tx.update(coupleRef, archivedPayload)
    } else {
      tx.set(coupleRef, archivedPayload)
    }

    for (const [mUid, uData] of snaps.entries()) {
      const prevCouple = getCoupleMap(uData)
      tx.update(db.collection('users').doc(mUid), {
        couple: {
          coupleId: null,
          partnerUid: null,
          partnerName: null,
          inheritedPro: false,
          inheritedProExpiresAt: null,
          lastUnpairedAt: now,
          pairCountThisYear:
            typeof prevCouple.pairCountThisYear === 'number' ? prevCouple.pairCountThisYear : 0,
          ...(typeof prevCouple.pairCountYear === 'number'
            ? { pairCountYear: prevCouple.pairCountYear }
            : {}),
        },
      })
    }
  })

  // Step B: Chunked ACL cleanup batches (<= 450 ops per batch)
  const batchOps: BatchOp[] = []

  for (const { ref, data } of affectedPockets) {
    const ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : uid
    batchOps.push({
      ref,
      data: {
        coupleId: null,
        visibility: 'private',
        readableUids: [ownerUid],
        writableUids: [ownerUid],
      },
    })
  }

  for (const { ref, data } of affectedTxs) {
    const creator = typeof data.createdByUid === 'string' ? data.createdByUid : uid
    const txPatch: Record<string, unknown> = {
      readableUids: [creator],
      writableUids: [creator],
    }
    const pocketId = typeof data.pocketId === 'string' ? data.pocketId : ''
    const pocketEntry = pocketId ? allPockets.get(pocketId) : undefined
    if (pocketEntry && pocketEntry.data.ownerUid !== creator) {
      const fallbackId = fallbackPocketByUid.get(creator)
      if (fallbackId) {
        txPatch.pocketId = fallbackId
      }
    }
    batchOps.push({ ref, data: txPatch })
  }

  for (const { ref, data } of affectedCats) {
    const ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : uid
    batchOps.push({
      ref,
      data: {
        coupleId: null,
        readableUids: [ownerUid],
      },
    })
  }

  if (batchOps.length > 0) {
    await commitUpdatesInChunks(db, batchOps)
  }

  return {
    ok: true,
    archivedCoupleId: coupleId,
    unsharedPocketsCount,
  }
}

export async function handleCreateInvite(
  req: ApiRequest,
  res: ApiResponse,
  deps?: HandlerDeps,
): Promise<void> {
  try {
    if (applyCors(req, res)) return
    requireMethod(req, 'POST')
    if (!deps?.db && !deps?.auth && isSupabaseAdminConfigured()) {
      const client = getSupabaseAdmin()
      const caller = await verifySupabaseBearerToken(req, client)
      parseJsonBody(req)
      const result = await createCoupleInviteSupabase({
        client,
        uid: caller.uid,
        callerName: caller.name,
        callerEmail: caller.email,
        now: deps?.now?.(),
      })
      sendJson(res, 200, result)
      return
    }
    const caller = await verifyBearerToken(req, deps?.auth)
    parseJsonBody(req)
    const db = asAdminDb(deps?.db) ?? ((await getAdminDb()) as unknown as AdminDbLike)
    const result = await createCoupleInvite({
      db,
      uid: caller.uid,
      callerName: caller.name,
      callerEmail: caller.email,
      now: deps?.now?.(),
    })
    sendJson(res, 200, result)
  } catch (err) {
    handleApiError(res, err)
  }
}

export async function handleAcceptInvite(
  req: ApiRequest,
  res: ApiResponse,
  deps?: HandlerDeps,
): Promise<void> {
  try {
    if (applyCors(req, res)) return
    requireMethod(req, 'POST')
    if (!deps?.db && !deps?.auth && isSupabaseAdminConfigured()) {
      const client = getSupabaseAdmin()
      const caller = await verifySupabaseBearerToken(req, client)
      const body = parseJsonBody<{ code?: unknown }>(req)
      const result = await acceptCoupleInviteSupabase({
        client,
        uid: caller.uid,
        code: body.code,
        callerName: caller.name,
        callerEmail: caller.email,
        now: deps?.now?.(),
      })
      sendJson(res, 200, result)
      return
    }
    const caller = await verifyBearerToken(req, deps?.auth)
    const body = parseJsonBody<{ code?: unknown }>(req)
    const db = asAdminDb(deps?.db) ?? ((await getAdminDb()) as unknown as AdminDbLike)
    const result = await acceptCoupleInvite({
      db,
      uid: caller.uid,
      code: body.code,
      callerName: caller.name,
      callerEmail: caller.email,
      now: deps?.now?.(),
    })
    sendJson(res, 200, result)
  } catch (err) {
    handleApiError(res, err)
  }
}

export async function handleUnpair(
  req: ApiRequest,
  res: ApiResponse,
  deps?: HandlerDeps,
): Promise<void> {
  try {
    if (applyCors(req, res)) return
    requireMethod(req, 'POST')
    if (!deps?.db && !deps?.auth && isSupabaseAdminConfigured()) {
      const client = getSupabaseAdmin()
      const caller = await verifySupabaseBearerToken(req, client)
      parseJsonBody(req)
      const result = await unpairCoupleSupabase({
        client,
        uid: caller.uid,
        now: deps?.now?.(),
      })
      sendJson(res, 200, result)
      return
    }
    const caller = await verifyBearerToken(req, deps?.auth)
    parseJsonBody(req)
    const db = asAdminDb(deps?.db) ?? ((await getAdminDb()) as unknown as AdminDbLike)
    const result = await unpairCouple({
      db,
      uid: caller.uid,
      now: deps?.now?.(),
    })
    sendJson(res, 200, result)
  } catch (err) {
    handleApiError(res, err)
  }
}

export const handleCoupleInvite = handleCreateInvite
export const handleCoupleAccept = handleAcceptInvite
export const handleCoupleUnpair = handleUnpair
