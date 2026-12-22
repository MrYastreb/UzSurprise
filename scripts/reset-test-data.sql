-- scripts/reset-test-data.sql
-- ВНИМАНИЕ: запускать ТОЛЬКО при переходе на боевой контур, после backup. НЕ запускать сейчас.
-- Порядок учитывает FK: journal -> orders -> events -> invoices.
begin;
delete from public.wallet_transactions;
delete from public.orders;
delete from public.atmos_payment_events;
delete from public.shop_commission_invoices;
update public.platform_wallet set balance = 0;
update public.shop_wallets set balance = 0;
update public.user_wallets set balance = 0;
update public.shops set commission_debt = 0, is_visible = true;
commit;