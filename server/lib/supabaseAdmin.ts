import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getHeader, HttpError, type ApiRequest } from './http.js'

export interface DecodedSupabaseCaller {
  uid: string
  email?: string
  name?: string
}

let cachedClient: SupabaseClient | null = null

export function isSupabaseAdminConfigured(): boolean {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim()
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  return Boolean(url && key)
}

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim()
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()

  if (!url || !serviceRoleKey) {
    throw new HttpError(
      500,
      'supabase_not_configured',
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable',
    )
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
  return cachedClient
}

export async function verifySupabaseBearerToken(
  req: ApiRequest,
  clientOverride?: SupabaseClient,
): Promise<DecodedSupabaseCaller> {
  const authHeader = getHeader(req, 'authorization')
  if (!authHeader) {
    throw new HttpError(401, 'unauthorized', 'Missing Authorization header')
  }

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
  if (!match || !match[1]) {
    throw new HttpError(401, 'unauthorized', 'Invalid Authorization header format')
  }

  const token = match[1].trim()
  if (!token) {
    throw new HttpError(401, 'unauthorized', 'Empty Bearer token')
  }

  const client = clientOverride ?? getSupabaseAdmin()
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) {
    throw new HttpError(401, 'invalid_token', 'Invalid or expired Supabase access token')
  }

  const meta = data.user.user_metadata as Record<string, unknown> | undefined
  return {
    uid: data.user.id,
    email: data.user.email ?? undefined,
    name: typeof meta?.display_name === 'string' ? meta.display_name : undefined,
  }
}
