# 05. The waitlist only pretends to work

**Priority**: must. **Effort**: 0.5 h with a form service; about 1 h with an own endpoint. **Where**: `frontend/web/site/config.js`, `site.js`.

## What was found

`config.js` on the live site: `waitlistUrl: ''`. In `site.js` the submit handler only calls `fetch` when `CONFIG.waitlistUrl` is set;
otherwise it goes straight to `status.textContent = "You're on the list..."` and resets the form. Visitors get a confirmation and
the address is thrown away. (It also fires `track('waitlist')` only if analytics is on, which it is not.)

Note that `config.js` is generated and must keep `production`/`staticPages` lines untouched (CLAUDE.md). Only edit `waitlistUrl`, `contactEmail`, `siteUrl`.

## Options

| Option | Time | Notes |
|---|---|---|
| **A. Formspree** (or Buttondown) | 20 min | Create a form, set `waitlistUrl` to its endpoint. Accepts POST JSON `{ email, country, page }` with `Accept: application/json`. Free tier. Email lands in the owner's inbox. Recommended for the demo. |
| **B. Own endpoint** | 1 h | API Gateway + Lambda + DynamoDB (or a `POST /waitlist` in the future `gateway`). Better for the privacy policy (data stays in the EU account). Needs CORS for the CloudFront origin and rate limiting. |
| **C. Hide the form** | 10 min | Remove the `#waitlist` section and the header CTA when `waitlistUrl` is empty. |

## Fix (do both A and a safety net)
1. Create the Formspree form, put the URL in `config.js`, redeploy (owner).
2. **Safety net in code**: when `waitlistUrl` is empty, hide the waitlist section and the "Join the waitlist" header and sheet links
   (`[data-shell="footer"] #waitlist`, `.header-cta`, `[data-sheet-waitlist]`) instead of confirming. A site must never say "You're on the list" without saving.
3. Add a duplicate-submit guard (disable the button while posting) and keep the error branch ("That didn't go through").
4. Privacy page: the waitlist stores email and country; check `privacy.html` says so and names the processor (Formspree).

## Verify
Submit a test address on the live site, see it arrive in the form service; turn the network off and see the error message;
empty `waitlistUrl` locally and confirm no form is shown.
