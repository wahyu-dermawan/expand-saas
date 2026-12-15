-- ============================================================================
-- Expense SaaS Kita — Migration 001: Multi-Tenant PostgreSQL Schema & RLS
-- Target: Supabase (PostgreSQL 15+, Singapore ap-southeast-1)
-- All monetary values use BIGINT (exact Rupiah, zero floating-point drift).
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. LAUNCH CONFIG (Singleton — server-only writes, public read for pricing/200-seat cap)
create table if not exists public.launch_config (
  id                     text primary key default 'default' check (id = 'default'),
  lifetime_seats_claimed int not null default 0 check (lifetime_seats_claimed >= 0 and lifetime_seats_claimed <= lifetime_seat_cap),
  lifetime_seat_cap      int not null default 200 check (lifetime_seat_cap > 0),
  batch1_cap             int not null default 100 check (batch1_cap > 0),
  monthly_promo_active   boolean not null default true,
  updated_at             timestamptz not null default now()
);

insert into public.launch_config (id, lifetime_seats_claimed, lifetime_seat_cap, batch1_cap, monthly_promo_active)
values ('default', 0, 200, 100, true)
on conflict (id) do nothing;

-- 2. COUPLES (Server-managed pairing & archived unpair snapshots)
create table if not exists public.couples (
  id          uuid primary key default gen_random_uuid(),
  member_a    uuid not null references auth.users(id) on delete cascade,
  member_b    uuid not null references auth.users(id) on delete cascade,
  status      text not null default 'active' check (status in ('active', 'archived')),
  created_at  timestamptz not null default now(),
  archived_at timestamptz,
  constraint couple_distinct_members check (member_a <> member_b)
);

-- 3. USERS (Profile, settings, server-only billing & couple link)
create table if not exists public.users (
  uid                      uuid primary key references auth.users(id) on delete cascade,
  display_name             text not null default 'Pengguna',
  email                    text not null default '',
  photo_url                text,
  locale                   text not null default 'id' check (locale in ('id', 'en')),
  currency                 text not null default 'IDR' check (currency = 'IDR'),

  -- Server-only billing fields (protected by trigger + RLS)
  billing_plan             text not null default 'free' check (billing_plan in ('free', 'pro_monthly', 'pro_annual', 'pro_lifetime')),
  billing_status           text not null default 'none' check (billing_status in ('none', 'active', 'expired')),
  pro_expires_at           timestamptz,
  lifetime_seat_number     int,
  ai_quota_monthly         int not null default 0,
  last_order_id            text,

  -- Server-only couple fields (protected by trigger + RLS)
  couple_id                uuid references public.couples(id) on delete set null,
  partner_uid              uuid references auth.users(id) on delete set null,
  partner_name             text,
  inherited_pro            boolean not null default false,
  inherited_pro_expires_at timestamptz,
  last_unpaired_at         timestamptz,
  pair_count_this_year     int not null default 0,
  pair_count_year          int,

  -- User-editable settings
  last_used_pocket_id      text not null default '',
  hide_amounts             boolean not null default false,
  has_seen_onboarding      boolean not null default false,
  onboarding_completed_at  timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- 4. COUPLE INVITES (6-char unambiguous codes, 24h TTL — server-only)
create table if not exists public.couple_invites (
  code         text primary key check (code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'),
  inviter_uid  uuid not null references auth.users(id) on delete cascade,
  inviter_name text not null,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'expired')),
  expires_at   timestamptz not null,
  used_by      uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- 5. POCKETS (Wallet / Budget / Goal + 3-Tier Privacy + Sinking Fund & Liquid Savings)
create table if not exists public.pockets (
  id                  uuid primary key default gen_random_uuid(),
  owner_uid           uuid not null references auth.users(id) on delete cascade,
  couple_id           uuid references public.couples(id) on delete set null,
  name                text not null check (char_length(trim(name)) between 1 and 80),
  color               text not null default '#0F766E',
  icon                text not null default 'icon:wallet',
  mode                text not null default 'wallet' check (mode in ('wallet', 'budget', 'goal')),
  visibility          text not null default 'private' check (visibility in ('private', 'readonly', 'shared')),
  initial_balance     bigint not null default 0,
  monthly_budget      bigint check (monthly_budget is null or monthly_budget >= 0),
  target_amount       bigint check (target_amount is null or target_amount >= 0),
  target_date         date,
  sinking_template_id text check (sinking_template_id is null or sinking_template_id in ('lebaran', 'pajak_stnk', 'kondangan', 'qurban', 'servis', 'tahun_ajaran')),
  is_liquid_savings   boolean,
  archived            boolean not null default false,
  readable_uids       uuid[] not null,
  writable_uids       uuid[] not null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- 6. CATEGORIES (Custom user categories; default categories live in app bundle)
create table if not exists public.categories (
  id            uuid primary key default gen_random_uuid(),
  owner_uid     uuid not null references auth.users(id) on delete cascade,
  couple_id     uuid references public.couples(id) on delete set null,
  emoji         text not null default 'icon:tag',
  label_id      text not null check (char_length(trim(label_id)) between 1 and 60),
  label_en      text not null check (char_length(trim(label_en)) between 1 and 60),
  color         text not null default '#0F766E',
  is_custom     boolean not null default true check (is_custom = true),
  readable_uids uuid[] not null,
  created_at    timestamptz not null default now()
);

-- 7. TRANSACTIONS (Expense / Income / Transfer / Refund with BIGINT exact Rupiah)
create table if not exists public.transactions (
  id                 uuid primary key default gen_random_uuid(),
  pocket_id          uuid not null references public.pockets(id) on delete cascade,
  type               text not null check (type in ('expense', 'income', 'transfer', 'refund')),
  amount             bigint not null check (amount > 0),
  category_id        text not null default 'lainnya',
  note               text not null default '',
  date               date not null,
  month_key          text not null check (month_key ~ '^\d{4}-\d{2}$'),
  created_by_uid     uuid not null references auth.users(id) on delete restrict,
  created_by_name    text not null default '',
  transfer_group_id  text,
  transfer_direction text check (transfer_direction is null or transfer_direction in ('out', 'in')),
  counterparty_label text,
  readable_uids      uuid[] not null,
  writable_uids      uuid[] not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- 8. REFLECTIONS (Strictly owner-private Worth-It / Biasa / Impulsif tags)
create table if not exists public.reflections (
  user_id        uuid not null references auth.users(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  tag            text not null check (tag in ('puas', 'biasa', 'impulsif')),
  updated_at     timestamptz not null default now(),
  primary key (user_id, transaction_id)
);

-- 9. PAYDAY CONFIGS (Strictly owner-private Ritual Gajian split template)
create table if not exists public.payday_configs (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  source_pocket_id      uuid references public.pockets(id) on delete set null,
  last_payday_month_key text check (last_payday_month_key is null or last_payday_month_key ~ '^\d{4}-\d{2}$'),
  allocations           jsonb not null default '[]'::jsonb,
  updated_at            timestamptz not null default now()
);

-- ============================================================================
-- PERFORMANCE INDEXES (Scales cleanly past 1,000+ users & millions of rows)
-- ============================================================================
create index if not exists idx_pockets_readable      on public.pockets using gin (readable_uids);
create index if not exists idx_pockets_owner         on public.pockets (owner_uid, archived);
create index if not exists idx_categories_readable   on public.categories using gin (readable_uids);
create index if not exists idx_tx_readable_month     on public.transactions using gin (readable_uids);
create index if not exists idx_tx_pocket_month       on public.transactions (pocket_id, month_key desc, date desc);
create index if not exists idx_tx_month_date         on public.transactions (month_key desc, date desc, created_at desc);
create index if not exists idx_tx_transfer_group     on public.transactions (transfer_group_id) where transfer_group_id is not null;
create index if not exists idx_reflections_user      on public.reflections (user_id);

-- ============================================================================
-- SECURITY TRIGGER: Prevent client-side tampering of server-only user fields
-- ============================================================================
create or replace function public.guard_user_server_fields()
returns trigger
language plpgsql
security definer
as $$
begin
  -- Allow service_role (Vercel backend / Postgres superuser) to update billing & couple
  if current_setting('request.jwt.claim.role', true) = 'service_role' or auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;

  if new.billing_plan is distinct from old.billing_plan
     or new.billing_status is distinct from old.billing_status
     or new.pro_expires_at is distinct from old.pro_expires_at
     or new.lifetime_seat_number is distinct from old.lifetime_seat_number
     or new.ai_quota_monthly is distinct from old.ai_quota_monthly
     or new.last_order_id is distinct from old.last_order_id
     or new.couple_id is distinct from old.couple_id
     or new.partner_uid is distinct from old.partner_uid
     or new.partner_name is distinct from old.partner_name
     or new.inherited_pro is distinct from old.inherited_pro
     or new.inherited_pro_expires_at is distinct from old.inherited_pro_expires_at
     or new.last_unpaired_at is distinct from old.last_unpaired_at
     or new.pair_count_this_year is distinct from old.pair_count_this_year
     or new.pair_count_year is distinct from old.pair_count_year then
    raise exception 'Billing and couple fields are managed by the server only';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_user_server_fields on public.users;
create trigger trg_guard_user_server_fields
before update on public.users
for each row execute function public.guard_user_server_fields();

-- ============================================================================
-- AUTO-ONBOARDING TRIGGER: Provision users row + default Dompet Utama on signup
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
  v_pocket_id uuid;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Pengguna'
  );

  insert into public.users (uid, display_name, email)
  values (new.id, v_display_name, coalesce(new.email, ''))
  on conflict (uid) do nothing;

  insert into public.pockets (
    owner_uid, couple_id, name, color, icon, mode, visibility,
    initial_balance, is_liquid_savings, archived, readable_uids, writable_uids
  )
  values (
    new.id, null, 'Dompet Utama', '#0F766E', 'icon:wallet', 'wallet', 'private',
    0, true, false, array[new.id], array[new.id]
  )
  returning id into v_pocket_id;

  update public.users
  set last_used_pocket_id = v_pocket_id::text
  where uid = new.id and last_used_pocket_id = '';

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================
alter table public.launch_config  enable row level security;
alter table public.couples        enable row level security;
alter table public.users          enable row level security;
alter table public.couple_invites enable row level security;
alter table public.pockets        enable row level security;
alter table public.categories     enable row level security;
alter table public.transactions   enable row level security;
alter table public.reflections    enable row level security;
alter table public.payday_configs enable row level security;

-- launch_config: public read, server-only write
create policy "launch_config_public_read"
  on public.launch_config for select
  using (true);

-- users: read/update own row only (trigger blocks billing/couple tampering)
create policy "users_select_own"
  on public.users for select
  using (auth.uid() = uid);

create policy "users_update_own"
  on public.users for update
  using (auth.uid() = uid)
  with check (auth.uid() = uid);

-- couples: members can read their own couple record; server-only writes
create policy "couples_select_member"
  on public.couples for select
  using (auth.uid() = member_a or auth.uid() = member_b);

-- couple_invites: no direct client access (server-only via service_role)

-- pockets: ACL-based read, owner create/delete, writable update
create policy "pockets_select_readable"
  on public.pockets for select
  using (auth.uid() = any(readable_uids));

create policy "pockets_insert_owner"
  on public.pockets for insert
  with check (
    auth.uid() = owner_uid
    and auth.uid() = any(readable_uids)
    and auth.uid() = any(writable_uids)
  );

create policy "pockets_update_writable"
  on public.pockets for update
  using (auth.uid() = any(writable_uids))
  with check (auth.uid() = any(writable_uids));

create policy "pockets_delete_owner"
  on public.pockets for delete
  using (auth.uid() = owner_uid);

-- categories: readable by members, owner create/update/delete
create policy "categories_select_readable"
  on public.categories for select
  using (auth.uid() = any(readable_uids));

create policy "categories_insert_owner"
  on public.categories for insert
  with check (auth.uid() = owner_uid and auth.uid() = any(readable_uids));

create policy "categories_update_owner"
  on public.categories for update
  using (auth.uid() = owner_uid)
  with check (auth.uid() = owner_uid);

create policy "categories_delete_owner"
  on public.categories for delete
  using (auth.uid() = owner_uid);

-- transactions: ACL-based read/write
create policy "transactions_select_readable"
  on public.transactions for select
  using (auth.uid() = any(readable_uids));

create policy "transactions_insert_writable"
  on public.transactions for insert
  with check (
    auth.uid() = created_by_uid
    and auth.uid() = any(writable_uids)
    and exists (
      select 1 from public.pockets p
      where p.id = pocket_id
        and auth.uid() = any(p.writable_uids)
    )
  );

create policy "transactions_update_writable"
  on public.transactions for update
  using (auth.uid() = any(writable_uids))
  with check (auth.uid() = any(writable_uids));

create policy "transactions_delete_writable"
  on public.transactions for delete
  using (auth.uid() = any(writable_uids));

-- reflections: strictly owner-private (partners can NEVER read or write)
create policy "reflections_owner_all"
  on public.reflections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- payday_configs: strictly owner-private
create policy "payday_configs_owner_all"
  on public.payday_configs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
