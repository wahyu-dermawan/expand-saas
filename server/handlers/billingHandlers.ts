import { createHmac, timingSafeEqual } from 'node:crypto'
import {
  asAdminDb,
  asDocSnapshot,
  type AdminAuthLike,
  type AdminDbLike,
  type HandlerDeps,
} from '../lib/adminTypes.js'
import {
  ANNUAL_PRICE_IDR,
  BATCH1_LIFETIME_PRICE_IDR,
  BATCH2_LIFETIME_PRICE_IDR,
  computeLaunchConfigResponse,
  LAUNCH_CONFIG_DEFAULTS,
  MONTHLY_PROMO_PRICE_IDR,
  MONTHLY_REGULAR_PRICE_IDR,
  PRO_AI_QUOTA_MONTHLY,
  type LaunchConfigResponse,
} from '../lib/billingUtils.js'
import { getAdminAuth, getAdminDb } from '../lib/firebaseAdmin.js'
import { getSupabaseAdmin, isSupabaseAdminConfigured } from '../lib/supabaseAdmin.js'
import {
  getLaunchConfigSupabase,
  processMayarWebhookSupabase,
} from './supabaseBillingHandlers.js'
import {
  applyCors,
  getHeader,
  handleApiError,
  HttpError,
  parseJsonBody,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../lib/http.js'

export type PaidPlanType = 'pro_monthly' | 'pro_annual' | 'pro_lifetime'

const DAY_MS = 86_400_000

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

function getQueryToken(req: ApiRequest): string | undefined {
  const q = req.query?.token
  if (typeof q === 'string' && q.trim()) return q.trim()
  if (Array.isArray(q) && typeof q[0] === 'string' && q[0].trim()) return q[0].trim()

  if (req.url && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'https://localhost')
      const tok = parsed.searchParams.get('token')
      if (tok && tok.trim()) return tok.trim()
    } catch {
      // ignore malformed URL
    }
  }
  return undefined
}

export function verifyMayarWebhookSecret(
  req: ApiRequest,
  rawBody: string,
  secret: string,
): boolean {
  const expected = secret.trim()
  if (!expected) {
    return false
  }

  const callbackToken = getHeader(req, 'x-callback-token')?.trim()
  if (callbackToken && timingSafeEqualStr(callbackToken, expected)) {
    return true
  }

  const authHeader = getHeader(req, 'authorization')?.trim()
  if (authHeader) {
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader)
    const token = bearerMatch ? bearerMatch[1]!.trim() : authHeader
    if (token && timingSafeEqualStr(token, expected)) {
      return true
    }
  }

  const queryToken = getQueryToken(req)
  if (queryToken && timingSafeEqualStr(queryToken, expected)) {
    return true
  }

  const sigHeader =
    getHeader(req, 'x-mayar-signature')?.trim() ??
    getHeader(req, 'x-webhook-signature')?.trim()
  if (sigHeader) {
    const cleanedSig = sigHeader.replace(/^sha256=/i, '').toLowerCase()
    const computed = createHmac('sha256', expected).update(rawBody).digest('hex').toLowerCase()
    if (timingSafeEqualStr(cleanedSig, computed)) {
      return true
    }
  }

  return false
}

function parseRecordLike(val: unknown): Record<string, unknown> {
  if (!val) return {}
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  if (typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>
  }
  return {}
}

function normalizePlan(val: unknown): PaidPlanType | null {
  if (typeof val !== 'string') return null
  const normalized = val.trim().toLowerCase()
  if (normalized === 'pro_monthly' || normalized === 'monthly') return 'pro_monthly'
  if (normalized === 'pro_annual' || normalized === 'annual' || normalized === 'yearly') {
    return 'pro_annual'
  }
  if (normalized === 'pro_lifetime' || normalized === 'lifetime' || normalized === 'founding') {
    return 'pro_lifetime'
  }
  return null
}

function resolvePlanFromProductOrAmount(
  productId: string | undefined,
  amount: number | null,
): PaidPlanType | null {
  if (productId) {
    if (process.env.MAYAR_PRODUCT_ID_MONTHLY && productId === process.env.MAYAR_PRODUCT_ID_MONTHLY) {
      return 'pro_monthly'
    }
    if (process.env.MAYAR_PRODUCT_ID_ANNUAL && productId === process.env.MAYAR_PRODUCT_ID_ANNUAL) {
      return 'pro_annual'
    }
    if (
      process.env.MAYAR_PRODUCT_ID_LIFETIME &&
      productId === process.env.MAYAR_PRODUCT_ID_LIFETIME
    ) {
      return 'pro_lifetime'
    }
  }

  if (amount === MONTHLY_PROMO_PRICE_IDR || amount === MONTHLY_REGULAR_PRICE_IDR) {
    return 'pro_monthly'
  }
  if (amount === ANNUAL_PRICE_IDR) {
    return 'pro_annual'
  }
  if (amount === BATCH1_LIFETIME_PRICE_IDR || amount === BATCH2_LIFETIME_PRICE_IDR) {
    return 'pro_lifetime'
  }

  return null
}

function isPaidStatus(status: unknown): { paid: boolean; knownUnpaid: boolean } {
  if (status === true) return { paid: true, knownUnpaid: false }
  if (status === false) return { paid: false, knownUnpaid: true }
  if (typeof status === 'string') {
    const s = status.trim().toUpperCase()
    if (['SUCCESS', 'PAID', 'SETTLED', 'COMPLETED'].includes(s)) {
      return { paid: true, knownUnpaid: false }
    }
    if (['PENDING', 'UNPAID', 'FAILED', 'EXPIRED', 'CANCELLED', 'CANCELED'].includes(s)) {
      return { paid: false, knownUnpaid: true }
    }
  }
  return { paid: false, knownUnpaid: false }
}

export interface ParsedMayarPayload {
  ignored?: boolean
  orderId: string
  uid?: string
  customerEmail?: string
  plan?: PaidPlanType
  amount: number | null
}

export function parseMayarWebhookPayload(rawPayload: Record<string, unknown>): ParsedMayarPayload {
  const data =
    rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data)
      ? (rawPayload.data as Record<string, unknown>)
      : rawPayload

  const rawOrderId = data.id ?? data.transactionId ?? data.orderId ?? rawPayload.id
  const orderId = typeof rawOrderId === 'string' || typeof rawOrderId === 'number'
    ? String(rawOrderId).trim()
    : ''

  if (!orderId) {
    throw new HttpError(400, 'missing_order_id', 'Webhook payload missing transaction/order id')
  }

  const statusInfo = isPaidStatus(data.status ?? rawPayload.status)
  if (!statusInfo.paid) {
    if (statusInfo.knownUnpaid) {
      return { ignored: true, orderId, amount: null }
    }
    throw new HttpError(400, 'invalid_payment_status', 'Webhook payment status is not paid')
  }

  const meta = {
    ...parseRecordLike(data.custom_field),
    ...parseRecordLike(data.extraData),
    ...parseRecordLike(data.metadata),
  }

  const uidCandidate =
    meta.uid ?? meta.ref ?? data.ref ?? data.uid ?? rawPayload.uid
  const uid = typeof uidCandidate === 'string' && uidCandidate.trim() ? uidCandidate.trim() : undefined

  const customerObj =
    data.customer && typeof data.customer === 'object'
      ? (data.customer as Record<string, unknown>)
      : undefined
  const emailCandidate =
    data.customerEmail ?? data.email ?? customerObj?.email ?? meta.email
  const customerEmail =
    typeof emailCandidate === 'string' && emailCandidate.trim()
      ? emailCandidate.trim()
      : undefined

  const rawAmount = data.amount ?? data.grossAmount ?? data.totalAmount
  const amount =
    typeof rawAmount === 'number' && Number.isFinite(rawAmount)
      ? rawAmount
      : typeof rawAmount === 'string' && rawAmount.trim() && Number.isFinite(Number(rawAmount))
        ? Number(rawAmount)
        : null

  const productObj =
    data.product && typeof data.product === 'object'
      ? (data.product as Record<string, unknown>)
      : undefined
  const productIdCandidate = data.productId ?? productObj?.id
  const productId =
    typeof productIdCandidate === 'string' && productIdCandidate.trim()
      ? productIdCandidate.trim()
      : undefined

  const plan =
    normalizePlan(meta.plan ?? data.plan ?? rawPayload.plan) ??
    resolvePlanFromProductOrAmount(productId, amount)

  if (!plan) {
    throw new HttpError(400, 'unknown_plan', 'Could not determine Pro plan from webhook payload')
  }

  return {
    orderId,
    uid,
    customerEmail,
    plan,
    amount,
  }
}

export async function getLaunchConfig(db: AdminDbLike): Promise<LaunchConfigResponse> {
  const snap = await db.doc('system/launchConfig').get()
  return computeLaunchConfigResponse(snap.exists ? snap.data() : null)
}

export async function processMayarWebhook(params: {
  db: AdminDbLike
  auth?: AdminAuthLike
  payload: Record<string, unknown>
  now?: number
}): Promise<{
  ok: true
  ignored?: boolean
  idempotent?: boolean
  uid?: string
  plan?: PaidPlanType | string
  proExpiresAt?: number | null
  lifetimeSeatNumber?: number
}> {
  const { db, auth, payload } = params
  const now = params.now ?? Date.now()
  const parsed = parseMayarWebhookPayload(payload)

  if (parsed.ignored) {
    return { ok: true, ignored: true }
  }

  let uid = parsed.uid
  if (!uid && parsed.customerEmail && auth?.getUserByEmail) {
    try {
      const fbUser = await auth.getUserByEmail(parsed.customerEmail)
      uid = fbUser.uid
    } catch {
      uid = undefined
    }
  }

  if (!uid) {
    throw new HttpError(400, 'missing_uid', 'Could not resolve user uid from webhook payload')
  }

  const plan = parsed.plan!
  const userRef = db.collection('users').doc(uid)
  const eventRef = db.collection('billingEvents').doc(parsed.orderId)
  const launchRef = db.doc('system/launchConfig')

  return db.runTransaction(async (tx) => {
    const eventSnap = asDocSnapshot(await tx.get(eventRef))
    const userSnap = asDocSnapshot(await tx.get(userRef))
    if (!userSnap.exists) {
      throw new HttpError(404, 'user_not_found', `User ${uid} not found`)
    }

    const userData = userSnap.data() ?? {}
    const existingBilling =
      userData.billing && typeof userData.billing === 'object'
        ? (userData.billing as Record<string, unknown>)
        : {}

    if (eventSnap.exists || existingBilling.lastOrderId === parsed.orderId) {
      const existingSeat =
        typeof existingBilling.lifetimeSeatNumber === 'number'
          ? existingBilling.lifetimeSeatNumber
          : undefined
      return {
        ok: true,
        idempotent: true,
        uid,
        plan: typeof existingBilling.plan === 'string' ? existingBilling.plan : plan,
        proExpiresAt:
          typeof existingBilling.proExpiresAt === 'number' ? existingBilling.proExpiresAt : null,
        ...(existingSeat !== undefined ? { lifetimeSeatNumber: existingSeat } : {}),
      }
    }

    const existingCouple =
      userData.couple && typeof userData.couple === 'object'
        ? (userData.couple as Record<string, unknown>)
        : {}
    const partnerUid =
      typeof existingCouple.partnerUid === 'string' && existingCouple.partnerUid.trim()
        ? existingCouple.partnerUid.trim()
        : null

    let partnerSnapExists = false
    const partnerRef = partnerUid ? db.collection('users').doc(partnerUid) : null
    if (partnerRef) {
      const pSnap = asDocSnapshot(await tx.get(partnerRef))
      partnerSnapExists = pSnap.exists
    }

    let proExpiresAt: number | null = null
    let lifetimeSeatNumber: number | null =
      typeof existingBilling.lifetimeSeatNumber === 'number'
        ? existingBilling.lifetimeSeatNumber
        : null

    if (plan === 'pro_lifetime') {
      const cfgSnap = asDocSnapshot(await tx.get(launchRef))
      const cfg = cfgSnap.exists ? cfgSnap.data() ?? {} : {}
      const claimed =
        typeof cfg.lifetimeSeatsClaimed === 'number' && Number.isFinite(cfg.lifetimeSeatsClaimed)
          ? cfg.lifetimeSeatsClaimed
          : 0
      const seatCap =
        typeof cfg.lifetimeSeatCap === 'number' && Number.isFinite(cfg.lifetimeSeatCap)
          ? cfg.lifetimeSeatCap
          : LAUNCH_CONFIG_DEFAULTS.lifetimeSeatCap
      const batch1Cap =
        typeof cfg.batch1Cap === 'number' && Number.isFinite(cfg.batch1Cap)
          ? cfg.batch1Cap
          : LAUNCH_CONFIG_DEFAULTS.batch1Cap

      if (claimed >= seatCap) {
        throw new HttpError(
          409,
          'lifetime_seats_exhausted',
          'Founding Lifetime seat cap (200 seats) has been reached',
        )
      }

      const nextClaimed = claimed + 1
      lifetimeSeatNumber = nextClaimed
      proExpiresAt = null

      tx.set(
        launchRef,
        {
          ...LAUNCH_CONFIG_DEFAULTS,
          ...cfg,
          lifetimeSeatsClaimed: nextClaimed,
          lifetimeSeatCap: seatCap,
          batch1Cap,
          currentLifetimePriceIdr:
            nextClaimed >= batch1Cap ? BATCH2_LIFETIME_PRICE_IDR : BATCH1_LIFETIME_PRICE_IDR,
          updatedAt: now,
        },
        { merge: true },
      )
    } else {
      const prevExp =
        existingBilling.status === 'active' &&
        typeof existingBilling.proExpiresAt === 'number' &&
        existingBilling.proExpiresAt > now
          ? existingBilling.proExpiresAt
          : now
      const durationMs = plan === 'pro_annual' ? 365 * DAY_MS : 30 * DAY_MS
      proExpiresAt = prevExp + durationMs
    }

    tx.update(userRef, {
      billing: {
        plan,
        status: 'active',
        proExpiresAt,
        lifetimeSeatNumber: plan === 'pro_lifetime' ? lifetimeSeatNumber : null,
        aiQuotaMonthly: PRO_AI_QUOTA_MONTHLY,
        lastOrderId: parsed.orderId,
        updatedAt: now,
      },
    })

    if (partnerRef && partnerSnapExists) {
      tx.update(partnerRef, {
        'couple.inheritedPro': true,
        'couple.inheritedProExpiresAt': proExpiresAt,
      })
    }

    tx.set(eventRef, {
      orderId: parsed.orderId,
      uid,
      plan,
      amount: parsed.amount,
      proExpiresAt,
      lifetimeSeatNumber: plan === 'pro_lifetime' ? lifetimeSeatNumber : null,
      processedAt: now,
    })

    return {
      ok: true,
      uid,
      plan,
      proExpiresAt,
      ...(plan === 'pro_lifetime' && lifetimeSeatNumber !== null ? { lifetimeSeatNumber } : {}),
    }
  })
}

export async function handleGetLaunchConfig(
  req: ApiRequest,
  res: ApiResponse,
  deps?: HandlerDeps,
): Promise<void> {
  try {
    if (applyCors(req, res)) return
    requireMethod(req, 'GET')
    if (!deps?.db && isSupabaseAdminConfigured()) {
      const config = await getLaunchConfigSupabase(getSupabaseAdmin())
      sendJson(res, 200, config)
      return
    }
    const db = asAdminDb(deps?.db) ?? ((await getAdminDb()) as unknown as AdminDbLike)
    const config = await getLaunchConfig(db)
    sendJson(res, 200, config)
  } catch (err) {
    handleApiError(res, err)
  }
}

export async function handleMayarWebhook(
  req: ApiRequest,
  res: ApiResponse,
  deps?: HandlerDeps,
): Promise<void> {
  try {
    if (applyCors(req, res)) return
    requireMethod(req, 'POST')

    const rawBody =
      typeof req.rawBody === 'string'
        ? req.rawBody
        : Buffer.isBuffer(req.rawBody)
          ? req.rawBody.toString('utf8')
          : typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body ?? {})

    const secret = deps?.webhookSecret ?? process.env.MAYAR_WEBHOOK_SECRET ?? ''
    if (!verifyMayarWebhookSecret(req, rawBody, secret)) {
      throw new HttpError(401, 'unauthorized_webhook', 'Invalid Mayar webhook signature or token')
    }

    const payload = parseJsonBody<Record<string, unknown>>(req)
    if (!deps?.db && isSupabaseAdminConfigured()) {
      const result = await processMayarWebhookSupabase({
        client: getSupabaseAdmin(),
        payload,
        now: deps?.now?.(),
      })
      sendJson(res, 200, result)
      return
    }
    const db = asAdminDb(deps?.db) ?? ((await getAdminDb()) as unknown as AdminDbLike)
    const auth =
      (deps?.auth as AdminAuthLike | undefined) ??
      ((await getAdminAuth()) as unknown as AdminAuthLike)
    const result = await processMayarWebhook({
      db,
      auth,
      payload,
      now: deps?.now?.(),
    })

    sendJson(res, 200, result)
  } catch (err) {
    handleApiError(res, err)
  }
}

export const handleLaunchConfig = handleGetLaunchConfig
