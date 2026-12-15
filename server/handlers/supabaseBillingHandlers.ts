import type { SupabaseClient } from '@supabase/supabase-js'
import {
  computeLaunchConfigResponse,
  LAUNCH_CONFIG_DEFAULTS,
  PRO_AI_QUOTA_MONTHLY,
  type LaunchConfigResponse,
} from '../lib/billingUtils.js'
import { HttpError } from '../lib/http.js'
import { parseMayarWebhookPayload, type PaidPlanType } from './billingHandlers.js'

const DAY_MS = 86_400_000

function toEpochMs(iso: unknown): number | null {
  if (typeof iso !== 'string' || !iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

export async function getLaunchConfigSupabase(
  client: SupabaseClient,
): Promise<LaunchConfigResponse> {
  const { data, error } = await client
    .from('launch_config')
    .select('*')
    .eq('id', 'default')
    .maybeSingle()

  if (error) {
    throw new HttpError(500, 'db_error', `Failed to read launch_config: ${error.message}`)
  }

  if (!data) {
    return computeLaunchConfigResponse(null)
  }

  const row = data as Record<string, unknown>
  return computeLaunchConfigResponse({
    lifetimeSeatsClaimed: row.lifetime_seats_claimed,
    lifetimeSeatCap: row.lifetime_seat_cap,
    batch1Cap: row.batch1_cap,
    monthlyPromoActive: row.monthly_promo_active,
  })
}

export async function processMayarWebhookSupabase(params: {
  client: SupabaseClient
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
  const { client, payload } = params
  const now = params.now ?? Date.now()
  const parsed = parseMayarWebhookPayload(payload)

  if (parsed.ignored) {
    return { ok: true, ignored: true }
  }

  let uid = parsed.uid
  if (!uid && parsed.customerEmail) {
    const { data: userByEmail } = await client
      .from('users')
      .select('uid')
      .ilike('email', parsed.customerEmail)
      .maybeSingle()
    if (userByEmail && typeof (userByEmail as Record<string, unknown>).uid === 'string') {
      uid = String((userByEmail as Record<string, unknown>).uid)
    }
  }

  if (!uid) {
    throw new HttpError(400, 'missing_uid', 'Could not resolve user uid from webhook payload')
  }

  const { data: userRow, error: userErr } = await client
    .from('users')
    .select('*')
    .eq('uid', uid)
    .maybeSingle()

  if (userErr) {
    throw new HttpError(500, 'db_error', `Failed to load user: ${userErr.message}`)
  }
  if (!userRow) {
    throw new HttpError(404, 'user_not_found', `User ${uid} not found`)
  }

  const u = userRow as Record<string, unknown>
  const plan = parsed.plan!

  // Idempotency guard via last_order_id
  if (u.last_order_id === parsed.orderId) {
    const existingSeat =
      typeof u.lifetime_seat_number === 'number' ? u.lifetime_seat_number : undefined
    return {
      ok: true,
      idempotent: true,
      uid,
      plan: typeof u.billing_plan === 'string' ? u.billing_plan : plan,
      proExpiresAt: toEpochMs(u.pro_expires_at),
      ...(existingSeat !== undefined ? { lifetimeSeatNumber: existingSeat } : {}),
    }
  }

  let proExpiresAt: number | null = null
  let lifetimeSeatNumber: number | null =
    typeof u.lifetime_seat_number === 'number' ? u.lifetime_seat_number : null

  if (plan === 'pro_lifetime') {
    const { data: cfgRow, error: cfgErr } = await client
      .from('launch_config')
      .select('*')
      .eq('id', 'default')
      .maybeSingle()

    if (cfgErr) {
      throw new HttpError(500, 'db_error', `Failed to read launch_config: ${cfgErr.message}`)
    }

    const cfg = (cfgRow as Record<string, unknown> | null) ?? {}
    const claimed =
      typeof cfg.lifetime_seats_claimed === 'number' ? cfg.lifetime_seats_claimed : 0
    const seatCap =
      typeof cfg.lifetime_seat_cap === 'number'
        ? cfg.lifetime_seat_cap
        : LAUNCH_CONFIG_DEFAULTS.lifetimeSeatCap

    if (claimed >= seatCap) {
      throw new HttpError(
        409,
        'lifetime_seats_exhausted',
        'Founding Lifetime seat cap (200 seats) has been reached',
      )
    }

    const nextClaimed = claimed + 1
    // Optimistic concurrency check on lifetime_seats_claimed
    const { data: updatedCfg, error: updCfgErr } = await client
      .from('launch_config')
      .update({
        lifetime_seats_claimed: nextClaimed,
        updated_at: new Date(now).toISOString(),
      })
      .eq('id', 'default')
      .eq('lifetime_seats_claimed', claimed)
      .select('lifetime_seats_claimed')
      .maybeSingle()

    if (updCfgErr || !updatedCfg) {
      throw new HttpError(
        409,
        'seat_claim_conflict',
        'Concurrent Founding Lifetime seat claim detected; please retry',
      )
    }

    lifetimeSeatNumber = nextClaimed
    proExpiresAt = null
  } else {
    const prevExp = toEpochMs(u.pro_expires_at)
    const baseMs = u.billing_status === 'active' && prevExp && prevExp > now ? prevExp : now
    const durationMs = plan === 'pro_annual' ? 365 * DAY_MS : 30 * DAY_MS
    proExpiresAt = baseMs + durationMs
  }

  const proExpiresIso = proExpiresAt !== null ? new Date(proExpiresAt).toISOString() : null

  const { error: updUserErr } = await client
    .from('users')
    .update({
      billing_plan: plan,
      billing_status: 'active',
      pro_expires_at: proExpiresIso,
      lifetime_seat_number: plan === 'pro_lifetime' ? lifetimeSeatNumber : null,
      ai_quota_monthly: PRO_AI_QUOTA_MONTHLY,
      last_order_id: parsed.orderId,
      updated_at: new Date(now).toISOString(),
    })
    .eq('uid', uid)

  if (updUserErr) {
    throw new HttpError(500, 'db_error', `Failed to update user billing: ${updUserErr.message}`)
  }

  const partnerUid =
    typeof u.partner_uid === 'string' && u.partner_uid.trim() ? u.partner_uid.trim() : null
  if (partnerUid) {
    await client
      .from('users')
      .update({
        inherited_pro: true,
        inherited_pro_expires_at: proExpiresIso,
        updated_at: new Date(now).toISOString(),
      })
      .eq('uid', partnerUid)
  }

  return {
    ok: true,
    uid,
    plan,
    proExpiresAt,
    ...(plan === 'pro_lifetime' && lifetimeSeatNumber !== null ? { lifetimeSeatNumber } : {}),
  }
}
