export const LIFETIME_SEAT_CAP = 200
export const BATCH1_SEAT_CAP = 100
export const BATCH1_LIFETIME_PRICE_IDR = 299_000 as const
export const BATCH2_LIFETIME_PRICE_IDR = 399_000 as const
export const MONTHLY_PROMO_PRICE_IDR = 29_000 as const
export const MONTHLY_REGULAR_PRICE_IDR = 39_000 as const
export const ANNUAL_PRICE_IDR = 249_000 as const
export const PRO_AI_QUOTA_MONTHLY = 100

export interface LaunchConfigResponse {
  lifetimeSeatsClaimed: number
  lifetimeSeatCap: number
  batch1Cap: number
  currentLifetimePriceIdr: 299000 | 399000
  monthlyPromoActive: boolean
  currentMonthlyPriceIdr: 29000 | 39000
}

export const LAUNCH_CONFIG_DEFAULTS: LaunchConfigResponse = {
  lifetimeSeatsClaimed: 0,
  lifetimeSeatCap: LIFETIME_SEAT_CAP,
  batch1Cap: BATCH1_SEAT_CAP,
  currentLifetimePriceIdr: BATCH1_LIFETIME_PRICE_IDR,
  monthlyPromoActive: true,
  currentMonthlyPriceIdr: MONTHLY_PROMO_PRICE_IDR,
}

export function computeLaunchConfigResponse(
  raw?: Record<string, unknown> | null,
): LaunchConfigResponse {
  const claimed =
    typeof raw?.lifetimeSeatsClaimed === 'number' &&
    Number.isFinite(raw.lifetimeSeatsClaimed) &&
    raw.lifetimeSeatsClaimed >= 0
      ? Math.floor(raw.lifetimeSeatsClaimed)
      : LAUNCH_CONFIG_DEFAULTS.lifetimeSeatsClaimed

  const seatCap =
    typeof raw?.lifetimeSeatCap === 'number' &&
    Number.isFinite(raw.lifetimeSeatCap) &&
    raw.lifetimeSeatCap > 0
      ? Math.floor(raw.lifetimeSeatCap)
      : LAUNCH_CONFIG_DEFAULTS.lifetimeSeatCap

  const batch1Cap =
    typeof raw?.batch1Cap === 'number' &&
    Number.isFinite(raw.batch1Cap) &&
    raw.batch1Cap > 0
      ? Math.floor(raw.batch1Cap)
      : LAUNCH_CONFIG_DEFAULTS.batch1Cap

  const monthlyPromoActive =
    typeof raw?.monthlyPromoActive === 'boolean'
      ? raw.monthlyPromoActive
      : LAUNCH_CONFIG_DEFAULTS.monthlyPromoActive

  return {
    lifetimeSeatsClaimed: claimed,
    lifetimeSeatCap: seatCap,
    batch1Cap,
    currentLifetimePriceIdr:
      claimed >= batch1Cap ? BATCH2_LIFETIME_PRICE_IDR : BATCH1_LIFETIME_PRICE_IDR,
    monthlyPromoActive,
    currentMonthlyPriceIdr: monthlyPromoActive
      ? MONTHLY_PROMO_PRICE_IDR
      : MONTHLY_REGULAR_PRICE_IDR,
  }
}

/**
 * Returns the current calendar year in Asia/Jakarta (WIB, UTC+7).
 */
export function getWibYear(nowMs = Date.now()): number {
  return new Date(nowMs + 7 * 3_600_000).getUTCFullYear()
}

export interface OwnProStatus {
  active: boolean
  expiresAt: number | null
  plan: string
}

export function getOwnActivePro(
  userData?: Record<string, unknown> | null,
  nowMs = Date.now(),
): OwnProStatus {
  const billing =
    userData?.billing && typeof userData.billing === 'object'
      ? (userData.billing as Record<string, unknown>)
      : null

  if (!billing) {
    return { active: false, expiresAt: null, plan: 'free' }
  }

  const plan = typeof billing.plan === 'string' ? billing.plan : 'free'
  const status = typeof billing.status === 'string' ? billing.status : 'none'
  const proExpiresAt =
    typeof billing.proExpiresAt === 'number' && Number.isFinite(billing.proExpiresAt)
      ? billing.proExpiresAt
      : null

  if (plan === 'pro_lifetime' && status === 'active') {
    return { active: true, expiresAt: null, plan }
  }

  if (
    (plan === 'pro_monthly' || plan === 'pro_annual') &&
    status === 'active' &&
    (proExpiresAt === null || proExpiresAt > nowMs)
  ) {
    return { active: true, expiresAt: proExpiresAt, plan }
  }

  return { active: false, expiresAt: null, plan }
}
