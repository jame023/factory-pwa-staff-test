begin;

-- Keep server-side ownership and machine validation, while matching Admin
-- submission to the role already allowed by the insert and Storage policies.
create or replace function public.factory_production_report_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_owner uuid;
  v_sender text;
  v_machine text;
  v_role text;
begin
  v_owner := public.current_employee_id();
  if v_owner is null then
    raise exception using errcode='42501', message='PRODUCTION_REPORT_SESSION_REQUIRED';
  end if;

  select e.employee_name into v_sender
  from public.employees e
  where e.id=v_owner and e.active is true;
  if v_sender is null then
    raise exception using errcode='42501', message='PRODUCTION_REPORT_ACTIVE_EMPLOYEE_REQUIRED';
  end if;

  v_role := auth.jwt()->'app_metadata'->>'role';
  if v_role='employee' then
    if not exists (
      select 1 from public.employee_groups eg
      where eg.employee_id=v_owner and eg.group_name='ผลิต' and eg.active is true
    ) then
      raise exception using errcode='42501', message='PRODUCTION_REPORT_PRODUCTION_GROUP_REQUIRED';
    end if;
  elsif v_role is distinct from 'admin' then
    raise exception using errcode='42501', message='PRODUCTION_REPORT_ROLE_REQUIRED';
  end if;

  select m.machine_name into v_machine
  from public.machines m
  where m.id=new.machine_id and m.work_group='ผลิต' and m.active is true;
  if v_machine is null then
    raise exception using errcode='22023', message='PRODUCTION_REPORT_MACHINE_UNAVAILABLE';
  end if;

  new.owner_id := v_owner;
  new.sender_name := v_sender;
  new.machine_name := v_machine;
  new.submitted_at := now();
  return new;
end;
$$;

-- Admin sees the same report list that the Admin route presents in the UI.
drop policy if exists factory_production_reports_select_owner_or_executive
  on public.factory_production_reports;
create policy factory_production_reports_select_owner_or_executive
on public.factory_production_reports
for select to authenticated
using (
  public.current_employee_id() is not null
  and exists (
    select 1 from public.employees actor
    where actor.id=public.current_employee_id() and actor.active is true
  )
  and (
    (owner_id=public.current_employee_id()
      and (auth.jwt()->'app_metadata'->>'role')='employee')
    or (auth.jwt()->'app_metadata'->>'role') in ('executive','admin')
  )
);

commit;
