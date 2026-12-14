export function formatIdr(amount: number, hideAmounts = false): string {
  if (hideAmounts) return 'Rp ••••••'
  const sign = amount < 0 ? '-' : ''
  return `${sign}Rp ${Math.abs(Math.round(amount)).toLocaleString('id-ID')}`
}

export function formatCompactIdr(amount: number, hideAmounts = false): string {
  if (hideAmounts) return '••••'
  const abs = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}jt`
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`
  return `${sign}${Math.round(abs)}`
}

export function parseIdr(raw: string): number {
  const digits = String(raw).replace(/[^0-9]/g, '')
  return digits ? Number(digits) : 0
}

/**
 * Safely evaluates simple inline keypad expressions like "28000+5000-3000".
 * Supports only non-negative integers with + and -.
 */
export function evaluateMathExpr(expr: string): number {
  const cleaned = expr.replace(/[\s.]/g, '')
  if (!cleaned) return 0
  const tokens = cleaned.match(/[+-]?\d+/g)
  if (!tokens) return 0
  const total = tokens.reduce((sum, token) => sum + Number(token), 0)
  return Math.max(0, Math.round(total))
}
