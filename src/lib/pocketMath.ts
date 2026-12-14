import type { CoupleScope, Pocket, Transaction } from '../types/models'

export interface PocketComputed {
  pocket: Pocket
  /** True carry-over wallet balance across all time up to end of selected month */
  balance: number
  /** Net expenses in the selected month (expenses - refunds; transfers excluded) */
  monthExpense: number
  /** Total income in the selected month (transfers excluded) */
  monthIncome: number
  /** Budget/goal progress percentage (0-100+) if mode is budget or goal */
  progressPct: number | null
  /** User's own logged expense inside this pocket in the selected month */
  myMonthExpense: number
}

/**
 * Strict visibility filter per CoupleScope:
 * - 'self': own private/readonly pockets + shared pockets
 * - 'partner': partner's readonly pockets + shared pockets
 * - 'combined': ONLY shared + both partners' readonly pockets (STRICTLY excludes private)
 */
export function filterPocketsByScope(
  pockets: Pocket[],
  scope: CoupleScope,
  currentUid: string,
): Pocket[] {
  const active = pockets.filter((p) => !p.archived)
  if (scope === 'combined') {
    return active.filter((p) => p.visibility !== 'private')
  }
  if (scope === 'partner') {
    return active.filter(
      (p) =>
        p.visibility === 'shared' ||
        (p.ownerUid !== currentUid && p.visibility === 'readonly'),
    )
  }
  return active.filter(
    (p) => p.ownerUid === currentUid || p.visibility === 'shared',
  )
}

/**
 * Computes carry-over wallet balance + monthly budget/goal progress for a pocket.
 */
export function computePocketMetrics(
  pocket: Pocket,
  transactions: Transaction[],
  monthKey: string,
  currentUid: string,
): PocketComputed {
  let balance = pocket.initialBalance
  let monthExpense = 0
  let monthIncome = 0
  let myMonthExpense = 0
  // Refunds are accumulated separately and netted after the loop so the
  // result does not depend on transaction order (Firestore returns newest-first).
  let monthRefund = 0
  let myMonthRefund = 0

  for (const tx of transactions) {
    if (tx.pocketId !== pocket.id) continue
    // Carry-over balance includes all transactions up through the viewed month
    if (tx.monthKey <= monthKey) {
      if (tx.type === 'income' || tx.type === 'refund') {
        balance += tx.amount
      } else if (tx.type === 'expense') {
        balance -= tx.amount
      } else if (tx.type === 'transfer') {
        balance += tx.transferDirection === 'in' ? tx.amount : -tx.amount
      }
    }

    if (tx.monthKey === monthKey) {
      if (tx.type === 'expense') {
        monthExpense += tx.amount
        if (tx.createdByUid === currentUid) myMonthExpense += tx.amount
      } else if (tx.type === 'refund') {
        monthRefund += tx.amount
        if (tx.createdByUid === currentUid) myMonthRefund += tx.amount
      } else if (tx.type === 'income') {
        monthIncome += tx.amount
      }
    }
  }

  monthExpense = Math.max(0, monthExpense - monthRefund)
  myMonthExpense = Math.max(0, myMonthExpense - myMonthRefund)

  let progressPct: number | null = null
  if (pocket.mode === 'budget' && pocket.monthlyBudget && pocket.monthlyBudget > 0) {
    progressPct = Math.round((monthExpense / pocket.monthlyBudget) * 100)
  } else if (pocket.mode === 'goal' && pocket.targetAmount && pocket.targetAmount > 0) {
    progressPct = Math.max(0, Math.round((balance / pocket.targetAmount) * 100))
  }

  return { pocket, balance, monthExpense, monthIncome, progressPct, myMonthExpense }
}
