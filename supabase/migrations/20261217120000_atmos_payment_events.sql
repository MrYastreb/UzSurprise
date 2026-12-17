-- supabase/migrations/20261217120000_atmos_payment_events.sql
-- Идемпотентность webhook на уровне внешнего transaction_id + аудит списаний.

create table if not exists public.atmos_payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'atmos',
  external_tx_id text not null,
  invoice_id uuid not null references public.shop_commission_invoices(id) on delete cascade,
  amount numeric not null check (amount > 0),
  status text not null default 'confirmed',
  created_at timestamptz not null default now(),
  constraint atmos_payment_events_uniq unique (provider, external_tx_id)
);

alter table public.atmos_payment_events enable row level security;
revoke insert, update, delete on public.atmos_payment_events from authenticated, anon;

drop policy if exists ape_select on public.atmos_payment_events;
create policy ape_select on public.atmos_payment_events
for select to authenticated
using (
  exists (
    select 1
    from public.shop_commission_invoices i
    join public.shops s on s.id = i.shop_id
    where i.id = atmos_payment_events.invoice_id
      and (s.owner_id = auth.uid() or public.get_user_role(auth.uid()) = 'admin')
  )
);

create or replace function public.mark_commission_invoice_paid(
  p_invoice_id uuid,
  p_provider text,
  p_external_tx_id text,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.shop_commission_invoices;
  v_inserted int;
begin
  if p_external_tx_id is not null and p_external_tx_id <> '' then
    insert into public.atmos_payment_events (provider, external_tx_id, invoice_id, amount, status)
    values (coalesce(p_provider, 'atmos'), p_external_tx_id, p_invoice_id, p_amount, 'confirmed')
    on conflict (provider, external_tx_id) do nothing;
    get diagnostics v_inserted = row_count;

    if v_inserted = 0 then
      -- повторный callback с тем же transaction_id: деньги не трогаем
      select * into v_inv from public.shop_commission_invoices where id = p_invoice_id;
      return jsonb_build_object(
        'success', true, 'duplicate', true,
        'invoice_id', v_inv.id, 'status', v_inv.status, 'paid_amount', v_inv.paid_amount,
        'provider', p_provider, 'external_tx_id', p_external_tx_id
      );
    end if;
  end if;

  select * into v_inv from public.pay_commission_invoice(p_invoice_id, p_amount);
  return jsonb_build_object(
    'success', true, 'duplicate', false,
    'invoice_id', v_inv.id, 'status', v_inv.status, 'paid_amount', v_inv.paid_amount,
    'provider', p_provider, 'external_tx_id', p_external_tx_id
  );
end;
$$;