# SIP 1.3.448 — local candidate, not published

Baseline: published 1.3.447 commit `669b13fd5003af625c87e8ef6ddedd89d4af219c`.
Destination when approved: jame023/factory-pwa-staff-test main / existing Supabase Main.

## Observable behavior

Both login buttons reserve an authentication window during the original tap, create a
five-minute request bound to the originating SIP's nonextractable RSA key, then open
the same SIP LIFF. The original PWA is not navigated away. LINE shows a confirmation
surface only; business modules are not imported there. After explicit confirmation,
the LINE ID token is encrypted with a fresh AES-GCM key wrapped to the recipient's
RSA-OAEP key. Only ciphertext crosses the database relay. The installed SIP receives
it on resume (or polls while visible), decrypts in memory, exchanges via the existing
Supabase native OIDC provider, then runs existing getUser and server authorization.

Android and iPhone use this same code. Automatic foregrounding is not implemented or
guaranteed; users explicitly tap the original SIP icon after LINE confirms sending.
No Supabase sessions are created or stored in the LINE confirmation surface. No LINE
tokens appear in URLs, browser storage, logs, or plaintext relay rows.

## Trust and lifecycle

- Reader and writer capabilities are independent random 256-bit values; their hashes
  are stored in the private table. The writer is in the short-lived LIFF URL, the
  reader stays in original SIP IndexedDB. Links must not be shared.
- Private key is nonextractable, stored as a CryptoKey in original SIP IndexedDB.
  This protects against a different browser context, not same-origin script compromise.
- An initiating-document sessionStorage marker also gates consumption: another Chrome
  tab sharing IndexedDB cannot consume the PWA's result first. Reload preserves the
  marker. If the OS destroys the context without restoring sessionStorage, restart
  login; original-context recovery after that destruction is not guaranteed.
- AES additional authenticated data binds ciphertext to the request ID.
- Receive deletes the result atomically. Send cannot replace a prior result.
- Logout deletes the pending local capability under the existing session lock. New
  requests replace the prior local recipient. Old relay rows cannot restore login.
- Relay state is not identity proof. Supabase verifies signature/issuer/audience/
  expiry; existing private SQL still verifies account identity and employee rights.
- Private table has RLS and no direct anon/authenticated privileges. One public RPC
  exposes capability-scoped operations only. Payload size and global live rows are
  bounded (18 KB / 1,000); expired rows are purged on create. Production traffic
  throttling and targeted denial of the global capacity require reviewer assessment.
- An interrupted response after consumption requires starting again; credentials
  are not cached in a reusable relay to conceal this failure.
- LIFF confirms the current LINE app account. To use a different account, change
  the LINE account before starting again. This differs from the old PKCE account picker.

## Verification and release boundary

Run `node --experimental-vm-modules --test --test-concurrency=4 tests/*.test.mjs tests/*.dom.mjs tests/*.integration.mjs`
with SIP_TEST_PGLITE and SIP_TEST_DOM pointing to existing test dependencies.
Fresh output is in review/test-output.txt; exact source/bundle hashes are in
review/manifest.json. tools/package_return.py verifies all ZIP bytes against source.

New checks execute real WebCrypto and PostgreSQL/PGlite relay operations, separate
originating/LINE storage, wrong recipients, ciphertext modification, expiry, replay,
cancellation/new attempts, pending session resume, and both button entry points with
Android/iPhone browser boundary fixtures. Fixtures do not prove mobile OS behavior.

**Pending:** independent review for this new version, actual codex review, approved
installation of supabase/changes/login_transfer.sql, Pages publication, and positive
native OIDC login on real Android/iPhone. Existing 1.3.447 authorization/exception
has not been silently extended. No live database/LINE/GitHub changes were made.
No new provider, service, subscription, paid tier, or billing setting is needed.

Install migration before deployment. Roll back frontend bundle first, then apply
supabase/rollbacks/login_transfer.sql if necessary. Existing 1.3.447 provider and
identity authorization migration remain intact. No employee records are changed.
