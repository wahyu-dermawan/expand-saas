export type Locale = 'id' | 'en'
export type PlanType = 'free' | 'pro_monthly' | 'pro_annual' | 'pro_lifetime'
export type BillingStatus = 'none' | 'active' | 'expired'

export type PocketMode = 'wallet' | 'budget' | 'goal'
export type PocketVisibility = 'private' | 'readonly' | 'shared'
export type TransactionType = 'expense' | 'income' | 'transfer' | 'refund'
export type CoupleScope = 'self' | 'partner' | 'combined'

export type ReflectionTag = 'puas' | 'biasa' | 'impulsif'

export type SinkingTemplateId =
  | 'lebaran'
  | 'pajak_stnk'
  | 'kondangan'
  | 'qurban'
  | 'servis'
  | 'tahun_ajaran'

export interface PaydaySplitAllocation {
  /** Stable slot identifier, e.g. 'needs', 'emergency', 'invest', 'fun' */
  id: string
  /** Display label for this allocation bucket */
  label: string
  /** Integer percentage 0..100; sum across allocations MUST equal 100 */
  pct: number
  /** Target Pocket ID (empty string if user has not mapped yet) */
  pocketId: string
}

export interface PaydayConfig {
  /** Primary wallet pocket where salary lands / splits originate */
  sourcePocketId: string
  /** Payday cycle key ('YYYY-MM') of last executed Ritual Gajian */
  lastPaydayMonthKey?: string | null
  /** Saved Pay-Yourself-First split template (1..8 rows summing to 100%) */
  allocations: PaydaySplitAllocation[]
}

export interface UserProfile {
  displayName: string
  email: string
  photoURL?: string | null
  locale: Locale
  currency: 'IDR'
  createdAt: number
}

export interface BillingInfo {
  plan: PlanType
  status: BillingStatus
  proExpiresAt: number | null
  lifetimeSeatNumber: number | null
  aiQuotaMonthly: number
  lastOrderId: string | null
}

export interface CoupleInfo {
  coupleId: string | null
  partnerUid: string | null
  partnerName: string | null
  inheritedPro: boolean
  inheritedProExpiresAt: number | null
  lastUnpairedAt: number | null
  pairCountThisYear: number
}

export interface UserSettings {
  lastUsedPocketId: string
  hideAmounts: boolean
  hasSeenOnboarding?: boolean
  onboardingCompletedAt?: number | null
  /** Hydrated in-memory from users/{uid}/private/paydayConfig (or demo state); NEVER written to users/{uid}.settings in Firestore */
  paydayConfig?: PaydayConfig | null
}

export interface UserDoc {
  uid: string
  profile: UserProfile
  billing: BillingInfo
  couple: CoupleInfo
  settings: UserSettings
}

export interface Pocket {
  id: string
  ownerUid: string
  coupleId: string | null
  name: string
  color: string
  icon: string
  mode: PocketMode
  visibility: PocketVisibility
  initialBalance: number
  monthlyBudget: number | null
  targetAmount: number | null
  archived: boolean
  readableUids: string[]
  writableUids: string[]
  createdAt: number
  /** F1: Explicit inclusion in Liquid Emergency Savings (null/undefined = wallet:true, budget/goal:false) */
  isLiquidSavings?: boolean | null
  /** F5: Target date YYYY-MM-DD (WIB-safe) for Sinking Fund / Goal auto set-aside */
  targetDate?: string | null
  /** F5: Optional Indonesian Sinking Fund template identifier */
  sinkingTemplateId?: SinkingTemplateId | null
}

export interface Transaction {
  id: string
  pocketId: string
  type: TransactionType
  amount: number
  categoryId: string
  note: string
  /** Local YYYY-MM-DD (WIB-safe, never UTC) */
  date: string
  /** YYYY-MM derived from date */
  monthKey: string
  createdByUid: string
  createdByName: string
  /** For paired transfer legs */
  transferGroupId?: string | null
  transferDirection?: 'out' | 'in' | null
  /** Masked counterparty label for cross-visibility transfers */
  counterpartyLabel?: string | null
  readableUids: string[]
  writableUids: string[]
  createdAt: number
  /** F6: Optional personal reflection tag on expense entries ('puas' | 'biasa' | 'impulsif') */
  reflectionTag?: ReflectionTag | null
}

export interface Category {
  id: string
  ownerUid?: string
  labelId: string
  labelEn: string
  emoji: string
  color: string
  isCustom?: boolean
  createdAt?: number
}
