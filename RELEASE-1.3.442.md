# Factory SIP 1.3.442 — audit fixes with iOS LINE Login

Prepared by combining the local audit candidate with the published `1.3.441` LINE Login release (`62525a45047f84185a50564d410a2d77d9b8f867`).

## Changes

- Carries forward the iOS Home Screen PWA LINE authorization handoff and account-switch fixes from `1.3.441`.
- Manual attendance keeps the employee owner separate from the acting Admin, uses the employee UUID, and records the audit receipt.
- The attendance RPC validates active employee-group eligibility, permissions, inputs, duplicate employee/day records, stale edits, and repeated request IDs. Existing owners remain selectable while correcting a record.
- Keeps the audit candidate's attendance, leave, delivery-history, historical-machine-correction, and screen-history fixes.
- Preserves absence and leave classifications when correcting attendance times.
- Adds Admin leave review to the employee workspace as well as the existing executive and Admin review routes, and adds a direct leave-review entry on the Admin home screen. Employee and executive permissions and screens are unchanged.
- Combines Admin's full employee leave flow (quota, attachment handling, editing, history, and calendar) with the manager review queue and reports in the employee workspace; existing notice history remains available and the calendar is shown once.
- Blocks Admin and executive self-review when they own a request or submitted it for someone else. The UI hides decision controls and both leave workflow RPC phases enforce the rule; a matching rollback is included.
- Recognizes legacy `ออฟฟิต` office-group records in the employee directory, Admin owner selector, and attendance RPC while preserving active group-membership validation.
- Updates cache-busting asset references and the service worker to `1.3.442`.

## Verification

- `node --experimental-vm-modules --test tests/*.test.mjs` — 132 tests passed, including Admin leave-route wiring, self-review guards, and legacy office-group checks.
- `node --check` — all 152 tracked JavaScript files and 26 MJS files passed syntax checks.
- The optional `tests/notification-pages.dom.mjs` run is pending because `jsdom` is not installed in this environment.
- SQL/PGlite integration tests were not run because `@electric-sql/pglite` is unavailable in this environment. This package has not been installed or applied to a database.

## Installation order (not executed)

1. After release approval, apply `supabase/changes/admin_attendance_owner.sql`, `supabase/changes/retain_original_inactive_machine.sql`, and `supabase/migrations/20261208070000_factory_leave_self_review_v1_3_442.sql` to the intended database.
2. Publish the matching `factory-pwa-staff-test-bundle.zip`.
3. Verify iOS LINE sign-in and account switching, eligible owner selection, server-side ownership checks and audit receipts, historical attendance correction, and screen-history filtering.

No SQL was applied to a live database while preparing this bundle.

## Rollback

Restore the previous `1.3.441` frontend bundle before applying the corresponding SQL files under `supabase/rollbacks/`. Attendance and Audit records already written remain intact.
