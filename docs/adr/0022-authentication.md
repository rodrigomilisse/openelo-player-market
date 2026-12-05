# ADR-0022: Authentication: username and password first, then Google and Apple

- **Status**: Proposed (plan). Two phases; phase 1 is needed for the closed beta.
  Beta stopgap built 2026-12-05: email and password sign-in inside market-service (see "Beta stopgap" at the end).
  The Keycloak/gateway design below is still the plan.
- **Date**: 2026-12-01

## Context

Today nobody signs in. `POST users` creates a user from a username, and every write
endpoint takes `userId` in its body, so anyone can act as anyone. The site keeps a
play wallet in the browser's `localStorage`. Spec §5 plans identity through Keycloak
(OAuth2/OIDC) and a Spring Cloud Gateway in front of the services
(`services/gateway/README.md`: token relay, rate limiting, security headers).

The site is static (Cloudflare Pages) and calls the API on another origin. Whatever
holds the session must survive cross-site scripting as well as possible, since the
site loads third-party scripts (Three.js from a CDN, fonts, analytics).

Requirements:

- Phase 1: sign up and sign in with a username (or email) and password; sign out;
  password reset by email; email verification before trading.
- Phase 2: Sign in with Google and Sign in with Apple, linked to the same OpenElo
  account when the email matches and is verified; Apple's "hide my email" relay works.
- Later: real money adds identity verification (KYC, Spec §4) and two-factor
  authentication; the design must allow both without a rewrite.

## Decision

### Proposed: the shape that both phases share

1. **Keycloak is the identity provider** (Spec §5). One realm, `openelo`. It stores
   credentials, hashes passwords, sends verification and reset emails, detects brute
   force, and later brokers Google and Apple. Services never see a password.
2. **The gateway is the only OAuth client, and the browser holds a cookie, not a
   token** (the backend-for-frontend or "token handler" pattern). The gateway runs the
   OIDC authorization-code flow with PKCE against Keycloak, keeps the tokens in its
   server-side session (Redis, already in the stack), and gives the browser one
   cookie: `__Host-openelo_session`, `HttpOnly; Secure; SameSite=Lax; Path=/`.
   JavaScript on the site never sees a token, so a script injected into the page can
   act while the page is open but cannot steal a session to use elsewhere.
3. **API and site share a parent domain** (`openelo.com` and `api.openelo.com`), so
   the cookie is first-party and `SameSite=Lax` works. CORS on the gateway allows
   only the site's origin, with credentials.
4. **CSRF**: every state-changing request needs the header `X-CSRF-Token`, whose
   value the gateway hands out at `GET /auth/session` and checks against the session
   (double-submit, bound to the session). `SameSite=Lax` is a second layer, not the
   only one.
5. **Services are resource servers.** The gateway relays the access token (a JWT,
   5-minute life) to the services. Each service validates it (Spring Security
   `oauth2ResourceServer`, issuer and audience checked) and takes the user from the
   `sub` claim. `userId` disappears from every request body (ADR-0021 A1.2).
6. **One OpenElo user per Keycloak subject.** `market-service` keeps
   `users (id, created_at, username)` and adds `identity_subject` (unique): the
   Keycloak `sub`. The first authenticated request of a new subject creates the user,
   wallet and escrow account (today's `SignUp`), idempotently. The username is the
   Keycloak `preferred_username`, unique and changeable once a month.
7. **Session lifetimes**: access token 5 minutes, refreshed by the gateway; idle
   timeout 30 days for play money (7 days once real money exists); absolute lifetime
   90 days. Sign out ends the gateway session and the Keycloak session (back-channel
   logout).
8. **Roles in Keycloak**: `trader` (every verified user), `admin` (operators: the dev
   clock, listings job, support reads). Unverified users can browse and fill a
   watchlist but cannot trade.

### Phase 1: username or email and password (closed beta)

1. Keycloak realm settings: registration with email, username and password; email
   verification on; password policy at least 10 characters, not the username or
   email, checked against a breached-password list (Keycloak's password blacklist
   policy with a downloaded list); hashing PBKDF2-SHA512 at Keycloak's default
   iterations, or Argon2 where the Keycloak version supports it; brute-force
   detection (temporary lockout after 10 failures, growing wait).
2. The sign-in and sign-up pages are Keycloak's, themed to look like the site (a
   Keycloak theme in `infra/keycloak/themes/openelo`). The site's "Sign in" link
   goes to `GET /auth/login?returnTo=`, which starts the flow.
3. Email: SMTP through a transactional sender (for example Amazon SES or Postmark),
   configured in the realm; the domain gets SPF, DKIM and DMARC.
4. Gateway endpoints:

   | Endpoint | Does |
   |---|---|
   | `GET /auth/login?returnTo=` | starts the code flow (PKCE), returns to `returnTo` on the site's origin only |
   | `GET /auth/callback` | finishes it, sets the cookie |
   | `GET /auth/session` | `{ signedIn, user: { id, username, emailVerified, roles }, csrfToken }`, or `signedIn: false` |
   | `POST /auth/logout` | ends both sessions |

5. The site: `api.js` calls `GET /auth/session` at start-up; the header shows "Sign in"
   or the username; market pages read the wallet, positions and orders from the API
   instead of `localStorage`. The browser wallet is kept only for the mock preview.
6. Infrastructure: Keycloak in `infra/compose.yml` for development (with its own
   Postgres database `keycloak`); on AWS, Keycloak on ECS Fargate with RDS, or
   Amazon Cognito if the owner prefers a managed service (see Alternatives).
7. Tests: an integration test per service with a Keycloak test container issuing
   tokens; gateway tests for cookie flags, CSRF refusal, `returnTo` validation and
   logout.

### Phase 2: Google and Apple

1. **Both are Keycloak identity providers**; the gateway and services do not change.
   The Keycloak sign-in page shows "Continue with Google" and "Continue with Apple"
   above the password form.
2. **Google**: an OAuth client in Google Cloud (type web application), redirect URI
   `https://auth.openelo.com/realms/openelo/broker/google/endpoint`, scopes
   `openid email profile`. The consent screen needs the privacy policy and terms URLs
   (the site's `privacy.html` and `terms.html` lose their draft label first).
3. **Apple**: an Apple Developer account (paid), an App ID with Sign in with Apple, a
   Services ID (the client id), a private key (`.p8`) with its key id and the team id.
   Keycloak's Apple provider (the community `keycloak-apple-social-identity-provider`
   extension, or the OIDC provider with a client secret that a small job re-signs
   every 6 months, since Apple's client secret is a JWT that expires) must be chosen.
   Apple sends the user's name only on the very first sign-in, so the first-broker-login
   flow must store it then. Apple may give a private relay address
   (`…@privaterelay.appleid.com`): emails sent there must come from a domain registered
   in Apple's developer console, or they bounce.
4. **Account linking**: first sign-in with Google or Apple whose email matches an
   existing verified OpenElo account asks the user to confirm with their password once
   (Keycloak's "first broker login" flow with "verify existing account by
   re-authentication"); no silent linking on email alone, since that lets anyone who
   controls an email at a provider take over an account. A new email creates a new
   account with the email marked verified (both providers verify emails).
5. Users can link and unlink providers from an account page (Keycloak account console,
   themed), as long as one way to sign in remains.
6. **Native apps later**: the same realm serves an iOS or Android app with the
   authorization-code flow and PKCE in the system browser (no embedded web views).
   App Store rules require Sign in with Apple in an iOS app that offers Google
   sign-in, which phase 2 already provides.

### Later (real money)

- Two-factor authentication (TOTP, then passkeys via WebAuthn), required before the
  first withdrawal.
- Identity verification (KYC) as a separate step and service; its result is a claim
  (`kyc_level`) Keycloak adds to the token, and market-service refuses real-money
  actions without it.

## Consequences

+ No password, password hash or provider secret in any OpenElo service.
+ Tokens never reach the browser's JavaScript.
+ Adding Google and Apple is configuration in Keycloak, not code in the services.
+ The same model scales to native apps, 2FA and KYC.
− Keycloak is one more component to run, upgrade and back up.
− The site and the API must share a parent domain for first-party cookies.
− Apple's expiring client secret and first-login-only name need care.

## Alternatives considered

- **Amazon Cognito** instead of Keycloak: managed, cheaper to operate, supports
  Google and Apple natively, fits an AWS deployment. Weaker theming of hosted pages
  and harder to run locally. A reasonable swap: the gateway, cookies and resource
  servers stay exactly as above, only the issuer changes.
- **Our own auth-service with Spring Security and a `credentials` table**: full
  control, but we would own password storage, reset flows, brute-force protection and
  every provider integration ourselves.
- **Tokens in `localStorage` with the site as a public OAuth client**: simpler, but any
  injected script can read and exfiltrate the token.
- **Spring Authorization Server**: a library, not a product; same ownership cost as
  our own service.

## Open points

1. Keycloak on Fargate or Cognito (decide with the AWS layout).
2. Whether usernames are public (shown on leaderboards) or the display name is separate.
3. Age gating and country restrictions at sign-up (needed with the legal opinion).

## Beta stopgap (2026-12-05)

The owner asked for accounts with email and password now, without waiting for Keycloak and a gateway.
`market-service` has `auth/*` endpoints: sign up (optionally giving an existing anonymous play account
its first sign-in, so credits and shares stay), log in, session, log out. Passwords are BCrypt hashes
(`credentials`), session tokens are random, stored only as SHA-256 (`sessions`), sent as an `HttpOnly`,
`Secure`, `SameSite=Lax` cookie on the site's own origin (`/api`, same CloudFront domain). An account that
has a sign-in refuses writes without its cookie; anonymous play accounts stay open. Sign-in is optional
and linked from the header. Missing against the plan above: email verification, password reset, a
breached-password list, CSRF token, Google and Apple, roles. Replace with the Keycloak design before real money.
