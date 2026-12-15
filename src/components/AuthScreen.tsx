import { useEffect, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Lock, Mail, Wallet } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
} from '../services/supabaseAuthService'
import type { Locale } from '../types/models'

interface AuthScreenProps {
  locale: Locale
  onChangeLocale: (locale: Locale) => void
  initialMode?: 'login' | 'register'
  onBack?: () => void
  onBackToLanding?: () => void
}

export default function AuthScreen({
  locale,
  onChangeLocale,
  initialMode = 'login',
  onBack,
  onBackToLanding,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    setMode(initialMode)
    setFormError(null)
  }, [initialMode])

  const handleBack = onBack ?? onBackToLanding
  const isEn = locale === 'en'

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) {
      setFormError(isEn ? 'Please enter your email address.' : 'Masukkan alamat email kamu.')
      return
    }
    if (password.length < 6) {
      setFormError(isEn ? 'Password must be at least 6 characters.' : 'Password minimal 6 karakter.')
      return
    }
    setFormError(null)
    setLoading(true)
    try {
      if (mode === 'login') {
        await loginWithEmail(email.trim(), password)
        toast.success(isEn ? 'Welcome back!' : 'Selamat datang kembali')
      } else {
        await registerWithEmail(email.trim(), password)
        toast.success(isEn ? 'Account & Main Wallet ready!' : 'Akun & Dompet Utama siap')
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || ''
      const rawMsg = ((err as Error)?.message || '').toLowerCase()
      const map: Record<string, string> = {
        invalid_credentials: isEn ? 'Wrong email or password' : 'Email atau password salah',
        user_already_exists: isEn ? 'Email already registered' : 'Email sudah terdaftar',
        email_exists: isEn ? 'Email already registered' : 'Email sudah terdaftar',
        weak_password: isEn ? 'Password min 6 characters' : 'Password minimal 6 karakter',
        validation_failed: isEn ? 'Invalid email address' : 'Format email tidak valid',
        email_not_confirmed: isEn
          ? 'Please confirm your email address first.'
          : 'Silakan verifikasi email kamu terlebih dahulu.',
      }
      let friendly = map[code]
      if (!friendly) {
        if (rawMsg.includes('invalid login credentials')) {
          friendly = isEn ? 'Wrong email or password' : 'Email atau password salah'
        } else if (rawMsg.includes('already registered')) {
          friendly = isEn ? 'Email already registered' : 'Email sudah terdaftar'
        } else if (rawMsg.includes('email not confirmed')) {
          friendly = isEn
            ? 'Please confirm your email address first.'
            : 'Silakan verifikasi email kamu terlebih dahulu.'
        }
      }
      toast.error(friendly || (err as Error)?.message || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  async function handleForgot() {
    if (!email.trim()) {
      toast.error(isEn ? 'Enter your email first' : 'Masukkan email kamu dulu')
      return
    }
    try {
      await requestPasswordReset(email.trim())
      toast.success(isEn ? 'Password reset email sent' : 'Link reset password dikirim ke email')
    } catch {
      toast.error(isEn ? 'Could not send reset email' : 'Gagal kirim reset password')
    }
  }

  return (
    <div className="min-h-screen bg-[var(--background)] flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-5">
        {handleBack && (
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-bold text-[var(--muted-foreground)] hover:text-[var(--primary)] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{isEn ? 'Back to overview' : 'Kembali ke beranda'}</span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]">
              <Wallet className="h-5 w-5" strokeWidth={2.1} />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-[var(--foreground)]">
                Expense Kita
              </h1>
              <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
                {isEn ? 'Solo & Couple Money Tracker' : 'Catat Harian & Pocket Pasangan'}
              </p>
            </div>
          </div>

          <div className="flex rounded-xl bg-[var(--muted)] p-0.5 border border-[var(--border)]">
            {(['id', 'en'] as Locale[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onChangeLocale(l)}
                className={`min-h-[32px] rounded-lg px-2 text-[10px] font-bold uppercase transition ${
                  locale === l
                    ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
                    : 'text-[var(--muted-foreground)]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="flex rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
          {(['login', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m)
                setFormError(null)
              }}
              className={`min-h-[40px] flex-1 rounded-lg py-2 text-xs font-bold transition ${
                mode === m
                  ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {m === 'login' ? (isEn ? 'Sign In' : 'Masuk') : isEn ? 'Create Account' : 'Daftar'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--foreground)]">Email</span>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5 focus-within:border-[var(--primary)]">
              <Mail className="h-4 w-4 text-[var(--muted-foreground)]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (formError) setFormError(null)
                }}
                placeholder="nama@email.com"
                className="flex-1 bg-transparent text-xs font-medium text-[var(--foreground)] placeholder:text-[var(--subtle-foreground)] outline-none"
              />
            </div>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--foreground)]">Password</span>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5 focus-within:border-[var(--primary)]">
              <Lock className="h-4 w-4 text-[var(--muted-foreground)]" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (formError) setFormError(null)
                }}
                placeholder={isEn ? 'Min. 6 characters' : 'Min. 6 karakter'}
                className="flex-1 bg-transparent text-xs font-medium text-[var(--foreground)] placeholder:text-[var(--subtle-foreground)] outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                tabIndex={-1}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {formError && (
            <p role="alert" className="text-xs font-semibold text-[var(--destructive-ink)]">
              {formError}
            </p>
          )}

          {mode === 'login' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleForgot}
                className="text-xs font-semibold text-[var(--primary)] hover:underline"
              >
                {isEn ? 'Forgot password?' : 'Lupa password?'}
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] py-3 text-xs font-bold text-[var(--primary-foreground)] shadow-xs disabled:opacity-60 transition"
          >
            <span>
              {loading
                ? isEn
                  ? 'Loading...'
                  : 'Memproses...'
                : mode === 'login'
                  ? isEn
                    ? 'Sign In'
                    : 'Masuk'
                  : isEn
                    ? 'Create Free Account'
                    : 'Buat Akun Gratis'}
            </span>
          </button>
        </form>
      </div>
    </div>
  )
}
