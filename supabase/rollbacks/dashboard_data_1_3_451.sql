-- Roll back this RPC before PIN foundation rollback.
drop function if exists public.factory_dashboard_data(text,text,date,date);
