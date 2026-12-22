# Factory SIP PWA 1.3.444 — keep iOS PWA LINE login in-app

Prepared from the published `1.3.443` source at `6f59ac64b3728019f373f95d6ba3f3bf4728c6f0`.

## Change

- iOS Home Screen PWA login disables LINE Auto Login and uses LINE's web SSO flow in the PWA's authorization window. This avoids the Auto Login route that can launch the LINE app and return through a separate browser context.
- LINE may show its one-tap SSO confirmation when available, or its own email/QR login page when SSO is unavailable. SIP does not store LINE credentials.
- Desktop, Android, and ordinary browser login keep their existing behavior.

This release changes no Supabase schema or data, employee/LINE identity mappings, LINE channel settings, or credentials.

## Verification

`node --experimental-vm-modules --test tests/*.test.mjs` passed all 132 tests, including iOS PWA auth-window use, disabling Auto Login only in that context, PKCE parameters, unchanged ordinary browser behavior, session resumption, and release cache references. DOM and PostgreSQL integration tests were not run. A real iPhone Home Screen PWA login remains necessary to confirm the OS-specific behavior.

## Rollback

Restore the published `1.3.443` frontend. No database rollback is required.
