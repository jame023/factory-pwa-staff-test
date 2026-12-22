-- Candidate PIN rollback. Run only after dashboard data RPC/client rollback and explicit approval.
begin;
drop function if exists public.factory_dashboard_admin(text,text,uuid,text);
drop function if exists public.factory_dashboard_pin_login(text,text);
drop function if exists public.factory_dashboard_pin_status(text);
drop function if exists public.factory_dashboard_pin_logout(text);
drop function if exists public.factory_dashboard_pin_rename(text,text);
drop function if exists private.factory_dashboard_session(text);
drop table if exists private.factory_dashboard_audit;
drop table if exists private.factory_dashboard_attempts;
drop table if exists private.factory_dashboard_devices;
drop table if exists private.factory_dashboard_config;
commit;
