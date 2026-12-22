-- Allow a signed-in active employee to read their own active card mapping.
-- The existing admin policy continues to control administrative reads.
create policy employee_rfid_cards_select_own_active
on public.employee_rfid_cards
for select to authenticated
using (
  active is true
  and employee_id = (select public.current_employee_id())
  and exists (
    select 1 from public.employees employee
    where employee.id = (select public.current_employee_id())
      and employee.active is true
  )
);
