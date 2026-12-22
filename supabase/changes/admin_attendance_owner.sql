-- Apply after review. No live records are modified by installing this RPC.
-- Runs with the caller's RLS permissions; never grants attendance access to employees.
BEGIN;
CREATE OR REPLACE FUNCTION public.factory_admin_attendance_save(
  p_id uuid, p_employee_id uuid, p_date date, p_check_in text, p_check_out text,
  p_expected_updated_at timestamptz, p_request_id uuid, p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE
  actor uuid := public.current_employee_id();
  oldrow public.factory_records%rowtype;
  saved public.factory_records%rowtype;
  employee public.employees%rowtype;
  clean_reason text := btrim(coalesce(p_reason,''));
  clock_in text := nullif(btrim(p_check_in),'');
  clock_out text := nullif(btrim(p_check_out),'');
  fingerprint text;
  body jsonb;
  in_seconds integer := -1;
  out_seconds integer := -1;
  late integer := 0;
  early integer := 0;
  ot integer := 0;
  audit_id uuid;
BEGIN
  IF auth.uid() IS NULL OR actor IS NULL OR NOT public.is_admin()
    OR auth.jwt()->'app_metadata'->>'role' IS DISTINCT FROM 'admin'
    OR NOT EXISTS(SELECT 1 FROM public.employees WHERE id=actor AND active IS TRUE)
  THEN RAISE EXCEPTION 'ATTENDANCE_ADMIN_FORBIDDEN' USING errcode='42501'; END IF;
  IF p_request_id IS NULL OR p_employee_id IS NULL OR p_date IS NULL
    OR p_date > (clock_timestamp() AT TIME ZONE 'Asia/Bangkok')::date
    OR length(clean_reason) NOT BETWEEN 3 AND 300
    OR (clock_in IS NULL AND clock_out IS NULL)
    OR (clock_in IS NOT NULL AND clock_in !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    OR (clock_out IS NOT NULL AND clock_out !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  THEN RAISE EXCEPTION 'ATTENDANCE_INPUT_INVALID' USING errcode='22023'; END IF;
  fingerprint:=encode(sha256(convert_to(jsonb_build_object('id',p_id,'owner',p_employee_id,'date',p_date,
    'in',clock_in,'out',clock_out,'reason',clean_reason,'expected',p_expected_updated_at)::text,'UTF8')),'hex');
  PERFORM pg_advisory_xact_lock(hashtextextended('attendance-request:'||actor::text||':'||p_request_id::text,0));
  SELECT (jsonb_populate_record(NULL::public.factory_records,new_value)).* INTO saved FROM public.audit_logs
    WHERE table_name='factory_records:attendance' AND actor_employee_id=actor
    AND new_value->>'request_id'=p_request_id::text ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN
    IF saved.payload->>'adminRequestFingerprint' IS DISTINCT FROM fingerprint
      THEN RAISE EXCEPTION 'ADMIN_REQUEST_CONFLICT' USING errcode='22023'; END IF;
    SELECT id INTO audit_id FROM public.audit_logs WHERE record_id=saved.id
      AND actor_employee_id=actor AND table_name='factory_records:attendance'
      AND new_value->>'request_id'=p_request_id::text ORDER BY created_at DESC LIMIT 1;
    IF audit_id IS NULL THEN RAISE EXCEPTION 'ADMIN_AUDIT_RECEIPT_MISSING'; END IF;
    RETURN jsonb_build_object('id',saved.id,'owner_id',saved.owner_id,'audit_verified',true,'duplicate',true);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('attendance-day:'||p_employee_id::text||':'||p_date::text,0));
  IF p_id IS NOT NULL THEN
    SELECT * INTO oldrow FROM public.factory_records WHERE id=p_id AND category='attendance' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'RECORD_NOT_FOUND' USING errcode='P0002'; END IF;
    IF oldrow.owner_id IS DISTINCT FROM p_employee_id THEN RAISE EXCEPTION 'OWNER_IMMUTABLE' USING errcode='42501'; END IF;
    IF oldrow.updated_at IS DISTINCT FROM p_expected_updated_at THEN
      RAISE EXCEPTION 'RECORD_CHANGED_RELOAD' USING errcode='40001'; END IF;
  ELSIF p_expected_updated_at IS NOT NULL THEN
    RAISE EXCEPTION 'ATTENDANCE_INPUT_INVALID' USING errcode='22023';
  END IF;
  SELECT candidate.* INTO employee FROM public.employees candidate WHERE candidate.id=p_employee_id
    AND ((candidate.active IS TRUE AND candidate.main_group IN ('ออฟฟิศ','ออฟฟิต','สกรีน','ผลิต','ขนส่ง')
      AND EXISTS(SELECT 1 FROM public.employee_groups membership WHERE membership.employee_id=candidate.id
        AND ((candidate.main_group IN ('ออฟฟิศ','ออฟฟิต') AND membership.group_name IN ('ออฟฟิศ','ออฟฟิต'))
          OR membership.group_name=candidate.main_group) AND membership.active IS TRUE)
      AND NOT EXISTS(SELECT 1 FROM public.employee_groups membership WHERE membership.employee_id=candidate.id
        AND membership.active IS TRUE AND membership.group_name IN ('Admin','ผู้บริหาร'))
      AND NOT EXISTS(SELECT 1 FROM public.employee_groups membership WHERE membership.employee_id=candidate.id
        AND membership.active IS TRUE GROUP BY membership.group_name HAVING count(*)>1))
      OR (p_id IS NOT NULL AND oldrow.owner_id=p_employee_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'EMPLOYEE_INVALID' USING errcode='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.factory_records WHERE category='attendance' AND owner_id=p_employee_id
    AND payload->>'date'=p_date::text AND id IS DISTINCT FROM p_id)
  THEN RAISE EXCEPTION 'ATTENDANCE_DAY_EXISTS' USING errcode='23505'; END IF;
  IF clock_in IS NOT NULL THEN in_seconds:=extract(epoch FROM clock_in::time)::integer; END IF;
  IF clock_out IS NOT NULL THEN out_seconds:=extract(epoch FROM clock_out::time)::integer; END IF;
  IF in_seconds>=0 AND out_seconds>=0 AND out_seconds<in_seconds THEN
    RAISE EXCEPTION 'ATTENDANCE_TIME_ORDER_INVALID' USING errcode='22023'; END IF;
  IF in_seconds>28800 THEN late:=ceil((in_seconds-28800)/60.0); END IF;
  IF out_seconds>=57600 AND out_seconds<61200 THEN early:=ceil((61200-out_seconds)/60.0); END IF;
  IF in_seconds>=0 AND out_seconds>in_seconds THEN
    IF out_seconds<57600 AND in_seconds<43200 AND out_seconds>43200 THEN ot:=ceil((out_seconds-43200)/60.0);
    ELSIF out_seconds>=62400 THEN
      ot:=ceil((out_seconds-61200)/60.0)-CASE WHEN out_seconds>=70800 THEN 30 ELSE 0 END;
    END IF;
  END IF;
  body:=coalesce(oldrow.payload,'{}')||jsonb_build_object('employee',employee.employee_name,'date',p_date,
    'checkIn',clock_in,'checkOut',clock_out,'lateMinutes',late,'earlyLeaveMinutes',early,'overtimeMinutes',greatest(ot,0),
    'recordedLateMinutes',CASE WHEN in_seconds>=43200 THEN 0 ELSE late END,
    'workdayStatus',CASE WHEN p_id IS NOT NULL THEN coalesce(oldrow.payload->>'workdayStatus','present') ELSE 'present' END,
    'workPeriod',CASE WHEN in_seconds>=43200 OR (out_seconds>=0 AND out_seconds<57600) THEN 'ครึ่งวัน'
      WHEN out_seconds>=57600 THEN 'เต็มวัน' ELSE '' END,
    'absent',CASE WHEN p_id IS NOT NULL THEN coalesce(oldrow.payload->'absent','false'::jsonb) ELSE 'false'::jsonb END,
    'status',CASE WHEN out_seconds>=0 THEN 'เลิกงาน' ELSE 'เข้างาน' END,
    'adminRequestFingerprint',fingerprint);
  IF p_id IS NULL THEN
    INSERT INTO public.factory_records(category,owner_id,group_name,payload,request_id,reason,created_by,updated_by)
      VALUES('attendance',p_employee_id,employee.main_group,body,p_request_id,clean_reason,actor,actor) RETURNING * INTO saved;
  ELSE
    UPDATE public.factory_records SET payload=body,request_id=p_request_id,reason=clean_reason,
      updated_by=actor,updated_at=clock_timestamp() WHERE id=p_id RETURNING * INTO saved;
  END IF;
  SELECT id INTO audit_id FROM public.audit_logs WHERE record_id=saved.id AND actor_employee_id=actor
    AND table_name='factory_records:attendance' AND new_value->>'request_id'=p_request_id::text
    ORDER BY created_at DESC LIMIT 1;
  IF audit_id IS NULL THEN RAISE EXCEPTION 'ADMIN_AUDIT_RECEIPT_MISSING'; END IF;
  RETURN jsonb_build_object('id',saved.id,'owner_id',saved.owner_id,'updated_at',saved.updated_at,
    'audit_id',audit_id,'audit_verified',true,'duplicate',false);
END;
$function$;
REVOKE ALL ON FUNCTION public.factory_admin_attendance_save(uuid,uuid,date,text,text,timestamptz,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.factory_admin_attendance_save(uuid,uuid,date,text,text,timestamptz,uuid,text) TO authenticated;
COMMIT;
