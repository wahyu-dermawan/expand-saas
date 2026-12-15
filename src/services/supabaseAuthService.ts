import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY.')
  }
  return supabase
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const client = requireSupabase()
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.user) {
    throw error || new Error('Gagal masuk akun')
  }
  return data.user
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  const client = requireSupabase()
  const displayName = email.split('@')[0] || 'Pengguna'
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
    },
  })
  if (error || !data.user) {
    throw error || new Error('Gagal mendaftar akun')
  }
  return data.user
}

export async function requestPasswordReset(email: string): Promise<void> {
  const client = requireSupabase()
  const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo })
  if (error) throw error
}

export async function logout(): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.auth.signOut()
  if (error) throw error
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export function onSupabaseAuthChange(
  callback: (session: Session | null) => void,
): () => void {
  if (!supabase) return () => undefined
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session)
  })
  return () => subscription.unsubscribe()
}
