-- supabase/migrations/20261222120000_grants_events_tokens.sql
-- Гранты: события читает authenticated через RLS (ape_select); service_role — полный доступ;
-- токены карт — только service_role (B.1: токен не читается клиентом).
-- Релаксация legacy NOT NULL без default в atmos_card_tokens.
grant select on public.atmos_payment_events to authenticated;
grant select, insert, update, delete on public.atmos_payment_events to service_role;
grant select, insert, update, delete on public.atmos_card_tokens to service_role;

do $$
declare r record;
begin
  for r in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'atmos_card_tokens'
      and is_nullable = 'NO'
      and column_default is null
      and column_name not in ('id', 'user_id', 'card_id')
  loop
    execute format('alter table public.atmos_card_tokens alter column %I drop not null', r.column_name);
  end loop;
end $$;
