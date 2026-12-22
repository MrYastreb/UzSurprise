-- supabase/migrations/20261222130000_order_status_safe_cleanup.sql
-- Безопасная часть гигиены order_status: триггер переходов на новой модели +
-- чистка осиротевших триггерных функций (проверка по ТЕЛУ prosrc, не по имени).
-- Дроп колонки отложен до патча update_order_status / refund_order_payment /
-- complete_order_delivery (их тела зеркалируют order_status).

-- 1) Триггер переходов — только новая колонка status
create or replace function public.fn_enforce_order_status_flow()
returns trigger
language plpgsql
as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if (old.status = 'pending'      and new.status in ('confirmed', 'cancelled'))
     or (old.status = 'confirmed'  and new.status in ('in_delivery', 'cancelled'))
     or (old.status = 'in_delivery' and new.status = 'completed') then
    return new;
  end if;
  raise exception 'Недопустимый переход статуса заказа: % -> %', old.status, new.status;
end;
$$;

drop trigger if exists trg_enforce_order_status_flow on public.orders;
create trigger trg_enforce_order_status_flow
before update of status on public.orders
for each row execute function public.fn_enforce_order_status_flow();

-- 2) Удалить осиротевшие триггерные функции, чьи ТЕЛА ссылаются на order_status
do $$
declare r record;
begin
  for r in
    select p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'pg_catalog.trigger'::pg_catalog.regtype
      and p.prosrc like '%order_status%'
      and not exists (select 1 from pg_trigger t where t.tgfoid = p.oid)
  loop
    execute format('drop function if exists public.%I() cascade', r.proname);
  end loop;
end $$;