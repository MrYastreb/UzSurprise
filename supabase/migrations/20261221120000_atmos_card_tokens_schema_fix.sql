-- supabase/migrations/20261221120000_atmos_card_tokens_schema_fix.sql
-- Доводка схемы atmos_card_tokens до канона (идемпотентно, повторно безопасно).
alter table public.atmos_card_tokens add column if not exists card_masked_pan text;
alter table public.atmos_card_tokens add column if not exists expiry text;
alter table public.atmos_card_tokens add column if not exists is_default boolean not null default true;
alter table public.atmos_card_tokens alter column card_masked_pan drop not null;
alter table public.atmos_card_tokens alter column expiry drop not null;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'atmos_card_tokens'
      and column_name = 'card_id' and data_type <> 'text'
  ) then
    alter table public.atmos_card_tokens alter column card_id type text using card_id::text;
  end if;
end $$;
