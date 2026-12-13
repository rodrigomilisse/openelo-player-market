# 10. Placeholder contact address

**Priority**: should. **Effort**: 15 minutes plus mailbox setup. **Where**: `frontend/web/site/config.js`.

## What was found
Live `config.js`: `contactEmail: ''`. `site.js` only rewrites `a[href^="mailto:hello@openelo.example"]` when `CONFIG.contactEmail` is set, so About and Privacy show `hello@openelo.example`.

## Fix
1. Choose an address. No domain yet (`siteUrl` is empty too), so use a real inbox the owner already reads, or set up Cloudflare Email Routing later when a domain exists (CONNECT.md item 3).
2. Set `contactEmail` in `config.js` (the generated lines `production` and `staticPages` stay untouched).
3. Grep for other occurrences of `openelo.example` in `site/*.html` (privacy and terms have their own text) and replace or drive them from the same config key.
4. Privacy and Terms say "Draft": do not remove the label until the company details and review are done (CONNECT.md item 8).

## Verify
`curl -s <site>/about.html | grep -c example` returns 0 after load; the mailto link opens the right address.
