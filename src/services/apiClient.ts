import { auth } from '../lib/firebase'

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '')

export interface LaunchConfigData {
  lifetimeSeatsClaimed: number
  lifetimeSeatCap: number
  batch1Cap: number
  currentLifetimePriceIdr: number
  monthlyPromoActive: boolean
  currentMonthlyPriceIdr: number
  annualPriceIdr: number
  soldOut?: boolean
}

export const DEFAULT_LAUNCH_CONFIG: LaunchConfigData = {
  lifetimeSeatsClaimed: 0,
  lifetimeSeatCap: 200,
  batch1Cap: 100,
  currentLifetimePriceIdr: 299_000,
  monthlyPromoActive: true,
  currentMonthlyPriceIdr: 29_000,
  annualPriceIdr: 249_000,
  soldOut: false,
}

export interface CoupleInviteResponse {
  code: string
  expiresAt: number
}

export interface CoupleAcceptResponse {
  ok: boolean
  coupleId: string
  partnerUid?: string
  partnerName?: string
  inheritedPro?: boolean
}

export interface CoupleUnpairResponse {
  ok: boolean
  archivedCoupleId: string
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth?.currentUser
  if (!currentUser) {
    throw new Error('Silakan masuk akun terlebih dahulu.')
  }
  const token = await currentUser.getIdToken()
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  }
}

async function requestJson<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; requireAuth?: boolean } = {},
): Promise<T> {
  const { method = 'GET', body, requireAuth = false } = options
  const headers: Record<string, string> = requireAuth
    ? await getAuthHeaders()
    : { 'Content-Type': 'application/json' }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const contentType = (res.headers?.get?.('content-type') || '').toLowerCase()
  const rawText = await res.text()
  let parsed: Record<string, unknown> | null = null
  if (rawText) {
    try {
      const value = JSON.parse(rawText) as unknown
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>
      }
    } catch {
      parsed = null
    }
  }

  if (!res.ok) {
    const msg =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      `Request failed (${res.status})`
    throw new Error(msg)
  }

  if ((contentType && !contentType.includes('json')) || !parsed) {
    throw new Error(
      'Layanan Mode Pasangan / API backend belum tersedia di hosting ini. Pastikan VITE_API_BASE_URL terkonfigurasi.',
    )
  }

  return parsed as T
}

export async function fetchLaunchConfig(): Promise<LaunchConfigData> {
  try {
    const data = await requestJson<Partial<LaunchConfigData>>('/api/launch-config')
    return {
      ...DEFAULT_LAUNCH_CONFIG,
      ...data,
    }
  } catch {
    return DEFAULT_LAUNCH_CONFIG
  }
}

export async function createCoupleInvite(): Promise<CoupleInviteResponse> {
  return requestJson<CoupleInviteResponse>('/api/couple/invite', {
    method: 'POST',
    body: {},
    requireAuth: true,
  })
}

export async function acceptCoupleInvite(code: string): Promise<CoupleAcceptResponse> {
  return requestJson<CoupleAcceptResponse>('/api/couple/accept', {
    method: 'POST',
    body: { code: code.trim().toUpperCase() },
    requireAuth: true,
  })
}

export async function unpairCouple(): Promise<CoupleUnpairResponse> {
  return requestJson<CoupleUnpairResponse>('/api/couple/unpair', {
    method: 'POST',
    body: {},
    requireAuth: true,
  })
}
