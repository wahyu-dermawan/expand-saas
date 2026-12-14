import type { Category, Pocket, PocketVisibility, UserDoc } from '../types/models'

export const TIER_LIMITS = {
  MAX_FREE_POCKETS: 3,
  MAX_FREE_SHARED_POCKETS: 1,
  MAX_FREE_CUSTOM_CATS: 3,
  FREE_ANALYTICS_MONTHS: 3,
  FOUNDING_SEATS_MAX: 200,
} as const

export interface PricingTier {
  id: 'pro_monthly' | 'pro_annual' | 'pro_lifetime'
  nameId: string
  nameEn: string
  priceIdr: number
  periodId: string
  periodEn: string
  badgeId?: string
  badgeEn?: string
  checkoutUrl: string
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'pro_monthly',
    nameId: 'Pro Bulanan',
    nameEn: 'Pro Monthly',
    priceIdr: 29_000,
    periodId: '/ bulan',
    periodEn: '/ month',
    checkoutUrl: (import.meta.env.VITE_MAYAR_CHECKOUT_MONTHLY_URL as string) || '',
  },
  {
    id: 'pro_annual',
    nameId: 'Pro Tahunan',
    nameEn: 'Pro Annual',
    priceIdr: 249_000,
    periodId: '/ tahun',
    periodEn: '/ year',
    badgeId: 'Hemat 28%',
    badgeEn: 'Save 28%',
    checkoutUrl: (import.meta.env.VITE_MAYAR_CHECKOUT_ANNUAL_URL as string) || '',
  },
  {
    id: 'pro_lifetime',
    nameId: 'Founding Lifetime',
    nameEn: 'Founding Lifetime',
    priceIdr: 299_000,
    periodId: 'sekali bayar',
    periodEn: 'one-time',
    badgeId: 'Batch 1 · 200 Seat',
    badgeEn: 'Batch 1 · 200 Seats',
    checkoutUrl: (import.meta.env.VITE_MAYAR_CHECKOUT_LIFETIME_URL as string) || '',
  },
]

export function isProActive(user: UserDoc | null, now = Date.now()): boolean {
  if (!user) return false
  const { billing, couple } = user
  if (billing.plan === 'pro_lifetime' && billing.status === 'active') return true
  if (
    (billing.plan === 'pro_monthly' || billing.plan === 'pro_annual') &&
    billing.status === 'active' &&
    (billing.proExpiresAt === null || billing.proExpiresAt > now)
  ) {
    return true
  }
  if (
    couple.inheritedPro &&
    (couple.inheritedProExpiresAt === null || couple.inheritedProExpiresAt > now)
  ) {
    return true
  }
  return false
}

export function getDaysUntilExpiry(user: UserDoc | null, now = Date.now()): number | null {
  if (!user) return null
  if (user.billing.plan === 'pro_lifetime') return null
  const exp = user.billing.proExpiresAt ?? user.couple.inheritedProExpiresAt
  if (!exp) return null
  return Math.ceil((exp - now) / 86_400_000)
}

export function canCreatePocket(
  user: UserDoc | null,
  activePockets: Pocket[],
  visibility: PocketVisibility,
  now = Date.now(),
): { allowed: boolean; reason?: 'pocket_limit' | 'shared_limit' | 'readonly_pro_only' } {
  if (isProActive(user, now)) return { allowed: true }
  if (visibility === 'readonly') return { allowed: false, reason: 'readonly_pro_only' }
  const ownActive = activePockets.filter((p) => !p.archived && p.ownerUid === user?.uid)
  if (ownActive.length >= TIER_LIMITS.MAX_FREE_POCKETS) {
    return { allowed: false, reason: 'pocket_limit' }
  }
  if (visibility === 'shared') {
    const sharedCount = activePockets.filter((p) => !p.archived && p.visibility === 'shared').length
    if (sharedCount >= TIER_LIMITS.MAX_FREE_SHARED_POCKETS) {
      return { allowed: false, reason: 'shared_limit' }
    }
  }
  return { allowed: true }
}

export function canCreateCustomCategory(
  user: UserDoc | null,
  customCategories: Category[],
): boolean {
  if (isProActive(user)) return true
  const ownCustom = customCategories.filter((c) => !c.ownerUid || c.ownerUid === user?.uid)
  return ownCustom.length < TIER_LIMITS.MAX_FREE_CUSTOM_CATS
}

/**
 * Builds a Mayar QRIS/VA checkout URL with user email & uid metadata prefilled.
 */
export function buildMayarCheckoutUrl(tier: PricingTier, user: UserDoc): string | null {
  if (!tier.checkoutUrl) return null
  const url = new URL(tier.checkoutUrl)
  url.searchParams.set('email', user.profile.email)
  url.searchParams.set('name', user.profile.displayName)
  url.searchParams.set('ref', user.uid)
  return url.toString()
}

export type RenewalWindowStatus = 'none' | 'h3' | 'h1' | 'expired'

export function getRenewalStatus(user: UserDoc | null, now = Date.now()): RenewalWindowStatus {
  if (!user) return 'none'
  if (user.billing.plan === 'pro_lifetime' && user.billing.status === 'active') return 'none'
  if (user.billing.status === 'expired') return 'expired'
  const exp = user.billing.proExpiresAt ?? user.couple.inheritedProExpiresAt
  if (exp !== null && exp <= now) return 'expired'
  const daysLeft = getDaysUntilExpiry(user, now)
  if (daysLeft === null) return 'none'
  if (daysLeft <= 0) return 'expired'
  if (daysLeft <= 1) return 'h1'
  if (daysLeft <= 3) return 'h3'
  return 'none'
}

export interface SoftDowngradeState {
  isDowngraded: boolean
  lockedPocketIds: Set<string>
  lockedCategoryIds: Set<string>
  excessPocketCount: number
  excessCategoryCount: number
}

/**
 * Non-destructive soft-downgrade computation after Pro expiry.
 * Keeps up to MAX_FREE_POCKETS (3, max 1 shared, no readonly) and
 * MAX_FREE_CUSTOM_CATS (3) writable; excess items remain visible as read-only
 * and unlock immediately upon renewal.
 */
export function computeSoftDowngrade(
  user: UserDoc | null,
  pockets: Pocket[],
  customCategories: Category[] = [],
  now = Date.now(),
): SoftDowngradeState {
  const lockedPocketIds = new Set<string>()
  const lockedCategoryIds = new Set<string>()

  if (!user || isProActive(user, now)) {
    return {
      isDowngraded: false,
      lockedPocketIds,
      lockedCategoryIds,
      excessPocketCount: 0,
      excessCategoryCount: 0,
    }
  }

  const ownActive = pockets
    .filter((p) => !p.archived && p.ownerUid === user.uid)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))

  let unlockedCount = 0
  let unlockedSharedCount = 0

  for (const p of ownActive) {
    if (p.visibility === 'readonly') {
      lockedPocketIds.add(p.id)
      continue
    }
    if (p.visibility === 'shared') {
      if (
        unlockedSharedCount >= TIER_LIMITS.MAX_FREE_SHARED_POCKETS ||
        unlockedCount >= TIER_LIMITS.MAX_FREE_POCKETS
      ) {
        lockedPocketIds.add(p.id)
        continue
      }
      unlockedSharedCount += 1
      unlockedCount += 1
      continue
    }
    if (unlockedCount >= TIER_LIMITS.MAX_FREE_POCKETS) {
      lockedPocketIds.add(p.id)
    } else {
      unlockedCount += 1
    }
  }

  const ownCustomCats = customCategories
    .filter((c) => !c.ownerUid || c.ownerUid === user.uid)
    .sort((a, b) => a.id.localeCompare(b.id))

  for (let i = TIER_LIMITS.MAX_FREE_CUSTOM_CATS; i < ownCustomCats.length; i += 1) {
    lockedCategoryIds.add(ownCustomCats[i].id)
  }

  const wasExpiredPro =
    user.billing.status === 'expired' ||
    (user.billing.plan !== 'free' &&
      user.billing.proExpiresAt !== null &&
      user.billing.proExpiresAt <= now)

  const isDowngraded = wasExpiredPro || lockedPocketIds.size > 0 || lockedCategoryIds.size > 0

  return {
    isDowngraded,
    lockedPocketIds,
    lockedCategoryIds,
    excessPocketCount: lockedPocketIds.size,
    excessCategoryCount: lockedCategoryIds.size,
  }
}

export const getSoftDowngradeState = computeSoftDowngrade
