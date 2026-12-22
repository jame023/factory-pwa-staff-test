# Factory SIP 1.3.441 — audit fixes

Prepared against `3eec820b918728b1366095c778cda522ec46d722` (1.3.440).

## Changes

- Manual attendance uses employee UUIDs, keeps the employee owner separate from the acting Admin, and checks an Audit receipt.
- The attendance RPC validates permissions and inputs, rejects duplicate employee/day records and stale edits, and recognizes repeated request IDs.
- Loading and unavailable inputs no longer count as an active save. Search filters no longer trigger unsaved business-entry warnings. Delivery history reads show inline progress.
- Historical corrections may retain the exact original inactive machine and its recorded name/code. New or different inactive machines remain forbidden.
- Manager screen history offers a date range of up to 366 days, complete range totals and 25 records per page, including datasets larger than 1,000 rows.
- Versioned assets and the service worker are prepared for 1.3.441.

## Installation order (not executed)

1. Apply `supabase/changes/admin_attendance_owner.sql` and `supabase/changes/retain_original_inactive_machine.sql` to the intended database after release approval.
2. Publish the matching 1.3.441 frontend bundle.
3. Verify employee selection, server ownership and Audit receipts, historical correction, date-filtered screen history, and navigation in the deployed application.

The SQL changes install functions only. They do not seed, remove or rewrite business records. Production RLS remains enabled. The attendance RPC is SECURITY INVOKER and requires a current active Admin; the existing historical-correction function retains its authorization checks.

## Rollback

Restore the matching 1.3.440 frontend before applying the corresponding SQL files under `supabase/rollbacks/`. Attendance and Audit records already written remain intact.

## Verification

Run existing and regression suites with Node, `SIP_TEST_DOM` pointing to a jsdom 26.1.0 installation and `SIP_TEST_PGLITE` pointing to @electric-sql/pglite 0.3.14:

`node --experimental-vm-modules --test tests/*.test.mjs tests/*.dom.mjs tests/*.integration.mjs`

The PostgreSQL integration fixture is isolated and simplified. Its results do not constitute a deployed Supabase RLS/grant or phone-device test. No live business records were written during implementation.
