-- LOCAL CANDIDATE ONLY. Do not apply until SIP 1.3.447 live changes are approved.
-- Requires a separate native Supabase OIDC provider with SIP channel audience.
BEGIN;
CREATE OR REPLACE FUNCTION private.factory_verified_line_subject(p_uid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT CASE WHEN count(*) > 0 AND count(DISTINCT i.provider_id) = 1
    AND bool_and(i.provider_id ~ '^U[0-9a-fA-F]{32}$'
      AND (i.identity_data->>'sub') IS NOT DISTINCT FROM i.provider_id)
    THEN min(i.provider_id) ELSE NULL END
  FROM auth.identities i WHERE i.user_id=p_uid
    AND i.provider IN ('custom:factory-pwa-line','custom:factory-pwa-line-liff')
$$;
REVOKE ALL ON FUNCTION private.factory_verified_line_subject(uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION private.factory_line_access_token_hook(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := nullif(event->>'user_id','')::uuid;
  v_claims jsonb := event->'claims';
  v_line text;
  v_employee public.employees%rowtype;
  v_role text;
begin
  if v_uid is null or jsonb_typeof(v_claims) is distinct from 'object' then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_INVALID_IDENTITY'));
  end if;

  if not exists (
    select 1 from auth.identities i
    where i.user_id=v_uid and i.provider IN ('custom:factory-pwa-line','custom:factory-pwa-line-liff')
  ) then
    return event;
  end if;

  v_line := private.factory_verified_line_subject(v_uid);
  if v_line is null then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_INVALID_IDENTITY'));
  end if;

  if (select count(*) from public.employees e where e.line_user_id=v_line) > 1 then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_ACCOUNT_DATA_CONFLICT'));
  end if;
  select e.* into v_employee
  from public.employees e
  where e.line_user_id=v_line;
  if not found then
    v_claims := jsonb_set(v_claims,'{app_metadata}',coalesce(v_claims->'app_metadata','{}'::jsonb) || jsonb_build_object('role','applicant','employee_id',null,'employee_status','not_found'),true);
    return jsonb_set(event,'{claims}',v_claims,true);
  end if;
  if v_employee.active is not true then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_ACCOUNT_INACTIVE'));
  end if;

  if exists (
    select 1
    from public.employee_groups g
    where g.employee_id=v_employee.id and g.active is true
    group by g.group_name
    having count(*) > 1
  ) then
    raise log 'FACTORY_ACCOUNT_DATA_CONFLICT';
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_ACCOUNT_DATA_CONFLICT'));
  end if;

  if v_employee.main_group is null or not exists (
    select 1
    from public.employee_groups g
    where g.employee_id=v_employee.id
      and g.group_name=v_employee.main_group
      and g.active is true
  ) then
    raise log 'FACTORY_ACCOUNT_DATA_CONFLICT';
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_ACCOUNT_DATA_CONFLICT'));
  end if;

  select case
    when bool_or(g.group_name='Admin') then 'admin'
    when bool_or(g.group_name='ผู้บริหาร') then 'executive'
    when count(*)>0 then 'employee'
    else 'none'
  end into v_role
  from public.employee_groups g
  where g.employee_id=v_employee.id and g.active is true;

  if v_role='none' then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','FACTORY_NO_GROUP'));
  end if;

  v_claims := jsonb_set(
    v_claims,
    '{app_metadata}',
    coalesce(v_claims->'app_metadata','{}'::jsonb)
      || jsonb_build_object(
        'role',v_role,
        'employee_id',v_employee.id,
        'employee_status','active'
      ),
    true
  );
  return jsonb_set(event,'{claims}',v_claims,true);
end;
$function$;

CREATE OR REPLACE FUNCTION private.factory_session_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := auth.jwt();
  v_line text;
  v_employee public.employees%rowtype;
  v_groups text[];
  v_role text;
begin
  if v_uid is null
    or coalesce((v_jwt->>'exp')::numeric,0) <= extract(epoch from now())
    or not exists (
      select 1 from auth.sessions s
      where s.user_id=v_uid
        and s.id::text=v_jwt->>'session_id'
        and (s.not_after is null or s.not_after>now())
    ) then
    return jsonb_build_object('authorized',false,'reason','session_expired');
  end if;

  v_line := private.factory_verified_line_subject(v_uid);
  if v_line is null then
    return jsonb_build_object('authorized',false,'reason','invalid_identity');
  end if;

  if (select count(*) from public.employees e where e.line_user_id=v_line) > 1 then
    return jsonb_build_object('authorized',false,'reason','data_conflict');
  end if;
  select e.* into v_employee
  from public.employees e
  where e.line_user_id=v_line;
  if not found then
    return jsonb_build_object('authorized',false,'reason','not_found');
  end if;
  if v_employee.active is not true then
    return jsonb_build_object('authorized',false,'reason','inactive');
  end if;

  if exists (
    select 1
    from public.employee_groups g
    where g.employee_id=v_employee.id and g.active is true
    group by g.group_name
    having count(*) > 1
  ) then
    raise log 'FACTORY_ACCOUNT_DATA_CONFLICT';
    return jsonb_build_object('authorized',false,'reason','data_conflict');
  end if;

  select coalesce(array_agg(g.group_name order by g.group_name),'{}'::text[])
  into v_groups
  from public.employee_groups g
  where g.employee_id=v_employee.id and g.active is true;

  if v_employee.main_group is null or not (v_employee.main_group = any(v_groups)) then
    raise log 'FACTORY_ACCOUNT_DATA_CONFLICT';
    return jsonb_build_object('authorized',false,'reason','data_conflict');
  end if;

  v_role := case
    when 'Admin'=any(v_groups) then 'admin'
    when 'ผู้บริหาร'=any(v_groups) then 'executive'
    when cardinality(v_groups)>0 then 'employee'
    else 'none'
  end;
  if v_role='none'
    or v_jwt->'app_metadata'->>'employee_id' is distinct from v_employee.id::text
    or v_jwt->'app_metadata'->>'role' is distinct from v_role then
    return jsonb_build_object('authorized',false,'reason','permissions_changed');
  end if;

  return jsonb_build_object(
    'authorized',true,
    'employee_id',v_employee.id,
    'role',v_role,
    'main_group',v_employee.main_group,
    'groups',v_groups
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.registration_identity()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid:=auth.uid(); v_jwt jsonb:=auth.jwt(); v_line text; v_name text; v_emp public.employees%rowtype;
begin
 if v_uid is null or coalesce((v_jwt->>'exp')::numeric,0)<=extract(epoch from now())
 or not exists(select 1 from auth.sessions s where s.user_id=v_uid and s.id::text=v_jwt->>'session_id' and (s.not_after is null or s.not_after>now())) then
   raise exception 'SESSION_EXPIRED' using errcode='42501';
 end if;
 v_line := private.factory_verified_line_subject(v_uid);
 select coalesce(nullif(btrim(i.identity_data->>'name'),''),nullif(btrim(i.identity_data->>'full_name'),''))
 into v_name from auth.identities i where i.user_id=v_uid and i.provider IN ('custom:factory-pwa-line','custom:factory-pwa-line-liff')
 and i.provider_id ~ '^U[0-9a-fA-F]{32}$' and i.identity_data->>'sub'=i.provider_id and i.provider_id=v_line order by i.provider limit 1;
 if v_line is null or v_name is null then raise exception 'VERIFIED_LINE_IDENTITY_REQUIRED' using errcode='42501'; end if;
 if (select count(*) from public.employees where line_user_id=v_line) > 1 then
   raise exception 'FACTORY_ACCOUNT_DATA_CONFLICT' using errcode='42501';
 end if;
 select * into v_emp from public.employees where line_user_id=v_line;
 return jsonb_build_object('line_user_id',v_line,'line_display_name',v_name,'employee_exists',v_emp.id is not null,'employee_active',v_emp.active);
end; $function$;

CREATE OR REPLACE FUNCTION private.registration_plan(p_id uuid, p_input jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.registration_requests%rowtype; e public.employees%rowtype;
 actor uuid; problems jsonb:='[]'; warnings jsonb:='[]'; groups jsonb; main text; mode text;
 current_groups jsonb; code text; fingerprint text;
begin
 actor:=private.registration_admin();
 if jsonb_typeof(p_input) is distinct from 'object' or
 p_input-array['groups','main_group','mode','confirm_reactivate','reason','expected_preview'] <> '{}'::jsonb
 then raise exception 'INVALID_APPROVAL_INPUT' using errcode='22023'; end if;
 if length(coalesce(p_input->>'reason',''))>2000 then raise exception 'INVALID_APPROVAL_INPUT' using errcode='22023'; end if;
 select * into r from public.registration_requests where id=p_id;
 if not found then raise exception 'REQUEST_NOT_FOUND' using errcode='P0002'; end if;
 groups:=coalesce(p_input->'groups',to_jsonb(array[]::text[])); main:=nullif(btrim(p_input->>'main_group'),'');
 mode:=coalesce(p_input->>'mode','create'); code:=nullif(btrim(r.employee_code),'');
 if r.status<>'pending' then problems:=problems||jsonb_build_array('REQUEST_ALREADY_REVIEWED'); end if;
 if r.line_user_id=(select line_user_id from public.employees where id=actor) then problems:=problems||jsonb_build_array('SELF_REVIEW_DENIED'); end if;
 if nullif(btrim(r.employee_name),'') is null then problems:=problems||jsonb_build_array('EMPLOYEE_NAME_REQUIRED'); end if;
 -- Provenance is written by registration_create, never supplied by the Browser.
 if r.line_user_id !~ '^U[0-9a-fA-F]{32}$' or not exists(
 select 1 from public.audit_logs a join auth.identities i on i.user_id::text=a.new_value->>'actor_auth_id'
 where a.table_name='registration_requests' and a.record_id=r.id and a.action='INSERT'
 and a.new_value->>'line_user_id'=r.line_user_id and i.provider IN ('custom:factory-pwa-line','custom:factory-pwa-line-liff')
 and i.provider_id=r.line_user_id and private.factory_verified_line_subject(i.user_id)=r.line_user_id and i.identity_data->>'sub'=i.provider_id
 ) then problems:=problems||jsonb_build_array('VERIFIED_LINE_IDENTITY_MISMATCH'); end if;
 if r.requested_groups ?| array['Admin','ผู้บริหาร'] or r.requested_main_group in ('Admin','ผู้บริหาร') then
 problems:=problems||jsonb_build_array('PRIVILEGED_GROUP_DENIED'); end if;
 if jsonb_typeof(groups) is distinct from 'array' then raise exception 'INVALID_GROUPS' using errcode='22023'; end if;
 if jsonb_array_length(groups)=0 or not (groups <@ '["ออฟฟิศ","สกรีน","ผลิต","ขนส่ง"]'::jsonb)
 or main is null or not(groups @> jsonb_build_array(main))
 or (select count(*)<>count(distinct value) from jsonb_array_elements(groups))
 then problems:=problems||jsonb_build_array('ORDINARY_GROUPS_AND_MAIN_REQUIRED'); end if;
 select * into e from public.employees where line_user_id=r.line_user_id;
 if e.id is not null then
 warnings:=warnings||jsonb_build_array(case when e.active is true then 'ACCOUNT_ALREADY_EXISTS' else 'INACTIVE_ACCOUNT_CONFIRMATION_REQUIRED' end);
 if e.active is true and mode<>'update_permissions' then problems:=problems||jsonb_build_array('EXPLICIT_PERMISSION_UPDATE_REQUIRED'); end if;
 if e.active is not true and (mode<>'reactivate' or p_input->'confirm_reactivate' is distinct from 'true'::jsonb) then problems:=problems||jsonb_build_array('REACTIVATION_CONFIRMATION_REQUIRED'); end if;
 if e.employee_code is not null and code is not null and lower(btrim(e.employee_code))<>lower(code) then problems:=problems||jsonb_build_array('EMPLOYEE_CODE_IDENTITY_CONFLICT'); end if;
 if exists(select 1 from public.employee_groups where employee_id=e.id and group_name in ('Admin','ผู้บริหาร')) then problems:=problems||jsonb_build_array('PRIVILEGED_ACCOUNT_USE_GROUP_ADMIN'); end if;
 elsif mode<>'create' then problems:=problems||jsonb_build_array('ACCOUNT_MODE_MISMATCH'); end if;
 if code is not null and exists(select 1 from public.employees where lower(btrim(employee_code))=lower(code) and id is distinct from e.id) then
 problems:=problems||jsonb_build_array('EMPLOYEE_CODE_CONFLICT'); end if;
 select coalesce(jsonb_agg(to_jsonb(g) order by g.group_name),'[]'::jsonb) into current_groups from public.employee_groups g where g.employee_id=e.id;
 fingerprint:=md5(to_jsonb(r)::text||coalesce(to_jsonb(e)::text,'null')||current_groups::text||(p_input-'expected_preview')::text);
 return jsonb_build_object('request',to_jsonb(r),'employee',case when e.id is null then null else to_jsonb(e) end,
 'existing_groups',current_groups,'groups',groups,'main_group',main,'mode',mode,'set_active',true,
 'errors',problems,'warnings',warnings,'can_approve',jsonb_array_length(problems)=0,'preview_token',fingerprint,
 'code_matches',(select coalesce(jsonb_agg(jsonb_build_object('employee_name',employee_name,'employee_code',employee_code)),'[]') from public.employees where code is not null and lower(btrim(employee_code))=lower(code) and id is distinct from e.id),
 'reviewer_id',actor,'line_verified',not(problems ? 'VERIFIED_LINE_IDENTITY_MISMATCH'));
end $function$;

COMMIT;

