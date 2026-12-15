import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  mapCategoryRow,
  mapPocketRow,
  mapTransactionRow,
  mapUserRow,
} from '../src/services/supabaseDataService'

const ROOT = resolve(process.cwd())
const MIGRATION_001 = readFileSync(resolve(ROOT, 'supabase/migrations/001_init.sql'), 'utf8')
const MIGRATION_002 = readFileSync(
  resolve(ROOT, 'supabase/migrations/002_analytics_rpcs.sql'),
  'utf8',
)

describe('Supabase PostgreSQL Schema, RLS & Row-Mapper Contracts', () => {
  it('001_init.sql creates all 9 core tables with BIGINT exact Rupiah and RLS enabled on every table', () => {
    const tables = [
      'launch_config',
      'couples',
      'users',
      'couple_invites',
      'pockets',
      'categories',
      'transactions',
      'reflections',
      'payday_configs',
    ]

    for (const table of tables) {
      expect(MIGRATION_001).toMatch(new RegExp(`create table if not exists public\\.${table}\\b`))
      expect(MIGRATION_001).toMatch(
        new RegExp(`alter table public\\.${table}\\s+enable row level security;`),
      )
    }

    // Exact BIGINT monetary columns
    expect(MIGRATION_001).toMatch(/initial_balance\s+bigint\b/)
    expect(MIGRATION_001).toMatch(/monthly_budget\s+bigint\b/)
    expect(MIGRATION_001).toMatch(/target_amount\s+bigint\b/)
    expect(MIGRATION_001).toMatch(/amount\s+bigint\s+not null check \(amount > 0\)/)
  })

  it('001_init.sql protects billing/couple fields via trigger and isolates reflections/payday_configs to owner only', () => {
    expect(MIGRATION_001).toContain('guard_user_server_fields()')
    expect(MIGRATION_001).toContain('handle_new_user()')
    expect(MIGRATION_001).toContain('on_auth_user_created')
    expect(MIGRATION_001).toContain('create policy "reflections_owner_all"')
    expect(MIGRATION_001).toContain('create policy "payday_configs_owner_all"')
    // couple_invites must NOT expose any client select/insert/update/delete policy
    expect(MIGRATION_001).not.toMatch(/on public\.couple_invites\s+for\s+(select|insert|update|delete|all)/i)
  })

  it('002_analytics_rpcs.sql defines security-invoker get_monthly_dashboard and get_yearly_bars RPCs', () => {
    expect(MIGRATION_002).toContain('create or replace function public.get_monthly_dashboard(')
    expect(MIGRATION_002).toContain('create or replace function public.get_yearly_bars(')
    const invokerMatches = MIGRATION_002.match(/security invoker/gi) || []
    expect(invokerMatches.length).toBeGreaterThanOrEqual(2)
  })

  it('row mappers accurately convert Postgres snake_case rows & stringified BIGINT values', () => {
    const user = mapUserRow(
      {
        uid: 'u-1',
        display_name: 'Rina',
        email: 'rina@example.com',
        locale: 'id',
        billing_plan: 'pro_lifetime',
        billing_status: 'active',
        lifetime_seat_number: 42,
        ai_quota_monthly: 100,
        couple_id: 'c-1',
        partner_uid: 'u-2',
        partner_name: 'Budi',
        inherited_pro: false,
        last_used_pocket_id: 'p-1',
        hide_amounts: true,
        has_seen_onboarding: true,
        created_at: '2026-12-01T00:00:00Z',
      },
      '',
    )
    expect(user.uid).toBe('u-1')
    expect(user.billing.plan).toBe('pro_lifetime')
    expect(user.billing.lifetimeSeatNumber).toBe(42)
    expect(user.couple.partnerName).toBe('Budi')
    expect(user.settings.hideAmounts).toBe(true)

    const pocket = mapPocketRow({
      id: 'p-1',
      owner_uid: 'u-1',
      name: 'Dana Darurat',
      color: '#0F766E',
      icon: 'icon:shield',
      mode: 'goal',
      visibility: 'private',
      initial_balance: '15000000',
      monthly_budget: null,
      target_amount: '50000000',
      is_liquid_savings: true,
      archived: false,
      readable_uids: ['u-1'],
      writable_uids: ['u-1'],
      created_at: '2026-12-01T00:00:00Z',
    })
    expect(pocket.initialBalance).toBe(15_000_000)
    expect(pocket.targetAmount).toBe(50_000_000)
    expect(pocket.isLiquidSavings).toBe(true)

    const tx = mapTransactionRow({
      id: 'tx-1',
      pocket_id: 'p-1',
      type: 'expense',
      amount: '75000',
      category_id: 'makan',
      note: 'Bakso Malang',
      date: '2026-12-15',
      month_key: '2026-12',
      created_by_uid: 'u-1',
      created_by_name: 'Rina',
      readable_uids: ['u-1'],
      writable_uids: ['u-1'],
      created_at: '2026-12-15T05:00:00Z',
    })
    expect(tx.amount).toBe(75_000)
    expect(tx.monthKey).toBe('2026-12')

    const cat = mapCategoryRow({
      id: 'cat-1',
      owner_uid: 'u-1',
      emoji: 'icon:coffee',
      label_id: 'Kopi',
      label_en: 'Coffee',
      color: '#0F766E',
      created_at: '2026-12-01T00:00:00Z',
    })
    expect(cat.labelId).toBe('Kopi')
    expect(cat.isCustom).toBe(true)
  })
})
