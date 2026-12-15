-- ============================================================================
-- Expense SaaS Kita — Migration 003: Least-Privilege Role Grants
-- Required when "Grant API access to new tables automatically" is disabled.
-- All row access remains strictly governed by RLS policies from 001_init.sql.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- Public read-only launch pricing / 200-seat cap
grant select on public.launch_config to anon, authenticated;

-- Authenticated user self-profile (trigger blocks billing/couple tampering)
grant select, update on public.users to authenticated;

-- Authenticated couple read (server-only writes via service_role)
grant select on public.couples to authenticated;

-- Authenticated user-owned & ACL-scoped workspace tables (strict RLS)
grant select, insert, update, delete on
  public.pockets,
  public.categories,
  public.transactions,
  public.reflections,
  public.payday_configs
to authenticated;

-- couple_invites intentionally has NO grants for anon or authenticated (server-only)

-- Full access for backend Vercel serverless functions (service_role)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function public.get_monthly_dashboard(text, text) to authenticated, service_role;
grant execute on function public.get_yearly_bars(int, text) to authenticated, service_role;
