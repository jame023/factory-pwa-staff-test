-- Roll back the frontend first. Recorded attendance and Audit history remain intact.
BEGIN;
DROP FUNCTION IF EXISTS public.factory_admin_attendance_save(uuid,uuid,date,text,text,timestamptz,uuid,text);
COMMIT;
