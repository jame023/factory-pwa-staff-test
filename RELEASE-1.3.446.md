# Factory SIP PWA 1.3.446

## Changes

- Continue from published 1.3.445, including its service-worker cache lifecycle fix for open older tabs.
- In installed iOS and Android PWAs, open LINE authorization from the sign-in tap in an app-owned window and allow LINE Auto Login. After LINE identity and current server permissions are verified, open the authorized SIP workspace directly.
- Remove the extra SIP account-confirmation page. When the current LINE identity is not mapped or is no longer authorized, show a separate “use another LINE account” action on the login screen. The regular sign-in action remains the one-tap Auto Login path.
- Preserve existing server-side active-status, employee, role, group, and route checks. No Supabase schema/data, LINE channel settings, or paid services were changed.

## Verification

- Full Node test suite: 131/131 passed.
- LINE login and session checks: 45/45 passed.
- Leave self-review and service-worker cache checks: 15/15 passed.
- `git -c core.whitespace=cr-at-eol diff --check`: passed.
- Optional DOM tests could not start because `jsdom` is not installed in this environment.
- Physical iOS and Android Home Screen tests are still needed to confirm each OS returns from LINE to the installed PWA. LINE Auto Login uses OS Universal Links/App Links, whose behavior can vary by device and settings.
