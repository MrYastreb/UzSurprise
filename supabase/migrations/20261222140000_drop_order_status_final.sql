-- supabase/migrations/20261222140000_drop_order_status_final.sql (v3, применена к БД)
-- Три функции пересозданы БЕЗ записи/чтения легаси-колонки; каст ::order_status (enum-тип) сохранён.
-- Предохранитель ловит только «голую» колонку, игнорируя каст и snake-имена.

create or replace function public.update_order_status(p_order_id uuid, p_new_status text)
returns jsonb language plpgsql security definer set search_path = public
as $functions$
declare v_is_shop_owner boolean;
begin
  select exists (select 1 from public.shops s
    where s.id = (select o.shop_id from public.orders o where o.id = p_order_id)
      and s.owner_id = auth.uid()) into v_is_shop_owner;
  if not coalesce(v_is_shop_owner, false) then
    return jsonb_build_object('success', false, 'error', 'Только владелец магазина может менять статус');
  end if;
  if not exists (select 1 from public.orders where id = p_order_id) then
    return jsonb_build_object('success', false, 'error', 'Заказ не найден');
  end if;
  -- допустимость перехода проверяет триггер переходов статусов
  update public.orders set status = p_new_status::order_status where id = p_order_id;
  return jsonb_build_object('success', true);
end;
$functions$;

create or replace function public.complete_order_delivery(p_order_id uuid, p_delivery_photo_url text)
returns jsonb language plpgsql security definer set search_path = public
as $functions$
declare
  v_order record; v_seller_share numeric; v_platform_share numeric; v_rate numeric; v_is_shop_owner boolean;
begin
  select exists (select 1 from public.orders o join public.shops s on o.shop_id = s.id
    where o.id = p_order_id and s.owner_id = auth.uid()) into v_is_shop_owner;
  if not coalesce(v_is_shop_owner, false) then
    return jsonb_build_object('success', false, 'error', 'Только владелец магазина может завершить заказ');
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Заказ не найден');
  end if;
  if v_order.status::text = 'completed' then
    return jsonb_build_object('success', false, 'error', 'Заказ уже завершён');
  end if;
  if v_order.status::text <> 'in_delivery' then
    return jsonb_build_object('success', false, 'error', 'Заказ должен быть в статусе in_delivery');
  end if;
  v_rate := coalesce(nullif(v_order.commission_rate, 0), 0.05);
  v_platform_share := round(coalesce(v_order.total_amount, 0) * v_rate, 2);
  v_seller_share := coalesce(v_order.total_amount, 0);
  update public.orders set
    status = 'completed'::order_status,
    completed_at = coalesce(completed_at, now()),
    delivery_photo_url = coalesce(p_delivery_photo_url, delivery_photo_url),
    commission_rate = v_rate,
    commission_amount = v_platform_share,
    platform_fee_amount = v_platform_share,
    fee_recorded = true
  where id = p_order_id;
  -- Долг и эскроу здесь НЕ двигаются: единственные писатели — триггеры перехода в completed.
  return jsonb_build_object('success', true, 'seller_share', v_seller_share,
    'platform_share', v_platform_share, 'fee_recorded', true);
end;
$functions$;

create or replace function public.refund_order_payment(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $functions$
declare
  v_order orders%rowtype; v_is_buyer boolean; v_is_shop_owner boolean; v_platform_id uuid;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Заказ не найден');
  end if;
  select (v_order.buyer_id = auth.uid()) into v_is_buyer;
  select exists(select 1 from shops where id = v_order.shop_id and owner_id = auth.uid()) into v_is_shop_owner;
  if not coalesce(v_is_buyer, false) and not coalesce(v_is_shop_owner, false) then
    return jsonb_build_object('success', false, 'error', 'Нет прав на отмену этого заказа');
  end if;
  if v_order.status not in ('pending', 'confirmed') then
    return jsonb_build_object('success', false, 'error', 'Нельзя отменить заказ в текущем статусе');
  end if;
  select id into v_platform_id from platform_wallet limit 1 for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Кошелёк платформы не найден');
  end if;
  update user_wallets set balance = balance + v_order.total_amount where user_id = v_order.buyer_id;
  update platform_wallet set balance = balance - v_order.total_amount where id = v_platform_id;
  update orders set status = 'cancelled' where id = p_order_id;
  insert into wallet_transactions (from_type, from_id, to_type, to_id, amount, order_id, description, created_at)
  values ('platform', v_platform_id, 'user', v_order.buyer_id, v_order.total_amount, p_order_id,
          'Возврат за отменённый заказ #' || substring(p_order_id::text, 1, 8), now());
  return jsonb_build_object('success', true);
end;
$functions$;

do $$
declare v text;
begin
  select string_agg(p.proname, ', ') into v
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind in ('f','p')
    and p.prosrc ~ '(^|[^:_a-z])order_status';
  if v is not null then
    raise exception 'DROP отменён: тела функций ссылаются на колонку order_status: %', v;
  end if;
end $$;

alter table public.orders drop column if exists order_status;