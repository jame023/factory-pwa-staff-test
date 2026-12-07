# Factory SIP 1.3.441 — iOS PWA LINE Login handoff

Prepared from the published `1.3.440` source at `3eec820b918728b1366095c778cda522ec46d722`.

## Change

- On iOS Home Screen web apps, open LINE OAuth in a window created directly by the user's login tap. This follows Apple's guidance for keeping OAuth in the installed web app's context, where its PKCE verifier and session are available.
- During account switching, reserve that window before the asynchronous sign-out begins, then reuse it for LINE authorization.
- After the callback verifies an active employee session, close the temporary OAuth window so the original PWA can resume and read the saved session.
- Desktop, Android, and ordinary browser login continue using the existing same-window OAuth flow.

This release changes no Supabase schema, employee records, LINE channel settings, or credentials.

## Verification

`node --experimental-vm-modules --test tests/*.test.mjs` passed all 118 tests, including iOS standalone detection, the PWA OAuth-window handoff, account switching before asynchronous sign-out, PKCE callback settings, session resumption, service-worker cache handling, and the unchanged browser path. The DOM and PostgreSQL integration suites were not run because their `SIP_TEST_DOM` and `SIP_TEST_PGLITE` dependencies are not configured. A real iPhone Home Screen PWA check remains necessary to confirm OS-specific window behavior.

## Rollback

Restore the published `1.3.440` frontend. No database rollback is required.
