-- ============================================================================
-- Expense SaaS Kita — Migration 002: Server-Side SQL Analytics RPCs
-- Eliminates full-table downloads for Ringkasan charts & carry-over balances.
-- ============================================================================

-- 1. GET MONTHLY DASHBOARD (Carry-over pocket balances + monthly spend/income/categories)
create or replace function public.get_monthly_dashboard(
  p_month_key text,
  p_scope text default 'self'
)
returns jsonb
language plpgsql
security invoker
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  with scoped_pockets as (
    select p.*
    from public.pockets p
    where v_uid = any(p.readable_uids)
      and p.archived = false
      and (
        (p_scope = 'self'     and (p.owner_uid = v_uid or p.visibility = 'shared'))
        or (p_scope = 'partner'  and p.owner_uid <> v_uid and p.visibility in ('readonly', 'shared'))
        or (p_scope = 'combined' and p.visibility in ('readonly', 'shared'))
      )
  ),
  pocket_aggs as (
    select
      sp.id as pocket_id,
      sp.name,
      sp.color,
      sp.icon,
      sp.mode,
      sp.visibility,
      sp.initial_balance
        + coalesce(sum(
            case
              when t.month_key <= p_month_key and t.type in ('income', 'refund') then t.amount
              when t.month_key <= p_month_key and t.type = 'expense' then -t.amount
              when t.month_key <= p_month_key and t.type = 'transfer' and t.transfer_direction = 'in' then t.amount
              when t.month_key <= p_month_key and t.type = 'transfer' and t.transfer_direction = 'out' then -t.amount
              else 0
            end
          ), 0) as balance,
      greatest(0,
        coalesce(sum(case when t.month_key = p_month_key and t.type = 'expense' then t.amount else 0 end), 0)
        - coalesce(sum(case when t.month_key = p_month_key and t.type = 'refund' then t.amount else 0 end), 0)
      ) as month_expense,
      coalesce(sum(case when t.month_key = p_month_key and t.type = 'income' then t.amount else 0 end), 0) as month_income
    from scoped_pockets sp
    left join public.transactions t
      on t.pocket_id = sp.id and v_uid = any(t.readable_uids)
    group by sp.id, sp.name, sp.color, sp.icon, sp.mode, sp.visibility, sp.initial_balance
  ),
  cat_aggs as (
    select
      t.category_id,
      count(*) as tx_count,
      coalesce(sum(t.amount), 0) as total
    from public.transactions t
    join scoped_pockets sp on sp.id = t.pocket_id
    where v_uid = any(t.readable_uids)
      and t.month_key = p_month_key
      and t.type = 'expense'
    group by t.category_id
    order by total desc
  )
  select jsonb_build_object(
    'month_key', p_month_key,
    'scope', p_scope,
    'month_expense_total', coalesce((select sum(month_expense) from pocket_aggs), 0),
    'month_income_total', coalesce((select sum(month_income) from pocket_aggs), 0),
    'total_balance', coalesce((select sum(balance) from pocket_aggs), 0),
    'pocket_summaries', coalesce((select jsonb_agg(to_jsonb(pa)) from pocket_aggs pa), '[]'::jsonb),
    'category_breakdown', coalesce((select jsonb_agg(to_jsonb(ca)) from cat_aggs ca), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- 2. GET YEARLY BARS (12 lightweight rows instead of downloading 10,000+ transactions)
create or replace function public.get_yearly_bars(
  p_year int,
  p_scope text default 'self'
)
returns table (
  month_num int,
  month_key text,
  expense_total bigint,
  income_total bigint
)
language sql
security invoker
stable
as $$
  with months as (
    select
      m as month_num,
      to_char(make_date(p_year, m, 1), 'YYYY-MM') as month_key
    from generate_series(1, 12) as m
  ),
  scoped_pockets as (
    select p.id
    from public.pockets p
    where auth.uid() = any(p.readable_uids)
      and p.archived = false
      and (
        (p_scope = 'self'     and (p.owner_uid = auth.uid() or p.visibility = 'shared'))
        or (p_scope = 'partner'  and p.owner_uid <> auth.uid() and p.visibility in ('readonly', 'shared'))
        or (p_scope = 'combined' and p.visibility in ('readonly', 'shared'))
      )
  )
  select
    ms.month_num,
    ms.month_key,
    greatest(0::bigint,
      coalesce(sum(case when t.type = 'expense' then t.amount else 0 end), 0)::bigint
      - coalesce(sum(case when t.type = 'refund' then t.amount else 0 end), 0)::bigint
    ) as expense_total,
    coalesce(sum(case when t.type = 'income' then t.amount else 0 end), 0)::bigint as income_total
  from months ms
  left join public.transactions t
    on t.month_key = ms.month_key
    and t.pocket_id in (select id from scoped_pockets)
    and auth.uid() = any(t.readable_uids)
  group by ms.month_num, ms.month_key
  order by ms.month_num asc;
$$;

grant execute on function public.get_monthly_dashboard(text, text) to authenticated;
grant execute on function public.get_yearly_bars(int, text) to authenticated;
