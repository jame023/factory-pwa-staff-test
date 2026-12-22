# Factory SIP PWA 1.3.445 — preserve old-tab assets during updates

Prepared from published `1.3.444` source at `a5879e073d2b3edf09b6c156d663c1290b3b455b`.

## Change

- The new service worker asks open SIP pages which app version they are running and retains old release caches while any page is on another version or cannot answer.
- Versioned JavaScript and CSS requested by an older open page are served from that page's release cache. Old caches are removed only after open pages confirm the active version, or when there are no open app pages.
- When the app becomes visible or focused again, it asks the worker to remove caches left behind after older tabs have closed.
- App asset URLs and the shell cache are versioned as `1.3.445` so the update does not overwrite the `1.3.444` cache.

This release changes no Supabase schema or data, employee or LINE identity mappings, LINE channel settings, or credentials.

## Verification

- `node --experimental-vm-modules --test tests/*.test.mjs`: 138 passed, 0 failed.
- `SIP_TEST_DOM=<jsdom module> node --test tests/*.dom.mjs`: 113 passed, 0 failed.
- The extracted deployment ZIP passed all 11 service-worker cache tests; all 229 bundled files match the corresponding source files.
- JavaScript syntax checks and `git -c core.whitespace=cr-at-eol diff --check` passed.
- Real iPhone and Android installed-PWA update checks remain outstanding.

## Rollback

Restore the published `1.3.444` frontend. No database rollback is required.
