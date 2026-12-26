# Security fixes report

- Package: Security Fixes (hardening follow-up to the audit fixes)
- Branch: security-fixes
- Last commit: the commit that adds this report (see the branch head)
- Done by: swizfcodes
- Date: 26/12/2026

## Built

- **`trust proxy` set to `'loopback'`** (`src/app.js`), from `1`. Behind cPanel/Passenger the app is reached only
  through the local web server, so only the loopback hop is trusted: `req.ip` becomes the real client the proxy
  forwards (not localhost-for-everyone, which `false` would cause, and not whichever hop `1` happened to land on). A
  client-supplied `X-Forwarded-For` is not believed **as long as the proxy is authoritative** for the client address
  (Apache `mod_remoteip`, or Cloudflare's `CF-Connecting-IP` if Cloudflare is put in front). This is the review's M2:
  `req.ip` feeds the sign-in throttle, the rate limiter and the audit trail's IP, so it must be the real client and
  not forgeable. The guarantee is completed at the edge and confirmed with a spoofed-header test after deployment
  (see *Not verified*).
- **Start-up refuses a default session key when the environment is not declared** (`src/config/index.js`). The
  production check already refused a weak `JWT_SECRET`; now an **undeclared** environment (no `NODE_ENV` set) also
  refuses to start on a placeholder, the development fallback, or no secret. This closes the trap where a deploy that
  forgot `NODE_ENV=production` silently falls back to a predictable, publicly known signing key, which would let a
  session token be forged. Local use is unchanged: `NODE_ENV=development` (as `.env.example`, `docker-compose.yml` and
  CI all set) still starts on the fallback; an undeclared environment with a strong secret still starts (as
  development). Only the dangerous combination is refused.
- **A restrictive `Permissions-Policy` response header** (`src/app.js`). Helmet sets the other security headers (CSP,
  HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, COOP/CORP) but no longer sets this one, so the
  browser features the app does not use (camera, microphone, geolocation, payment, usb, serial, bluetooth, the motion
  sensors, midi, display-capture, screen-wake-lock) are now switched off. Defence in depth; no behaviour change.
- **`npm run admin:unlock -- --username <name>`** (`scripts/admin-unlock.js`). Clears an account's sign-in lockout
  (`failed_attempts`, `locked_until`) from the server, audited as `UNLOCK` by `SYSTEM`, names only. It is the recovery
  path for the case where repeated failed sign-ins lock every administrator at once and no one is left to unlock the
  others in the app. It mirrors `scripts/admin-create.js` and the Users page's Unlock; it never reads or prints a
  password, a key or any secret.

## Why

Follow-up to the security review (`SECURITY-AUDIT.md`): M2 (`X-Forwarded-For` trusted so `req.ip` could be forged when
the proxy is not authoritative), L1 (no fail-safe when `NODE_ENV` is unset), L3 (missing `Permissions-Policy`), and M1
(a locked-out administrator tier has no in-app recovery). M3 (the `exceljs` -> `unzipper` advisory) is not changed
here: it is not reachable in this code (in-memory parse, administrators only), and the fix belongs with a dependency
bump plus `npm audit` in CI.

## Rule changes

- **Touching shared/core files outside one module** (`docs/waves/README.md`, *Touch only your module's files*): this
  package changes `src/app.js`, `src/config/index.js` and `package.json`, which belong to no single module. Why: the
  fixes are the proxy-trust setting, start-up and a global header, which live there. No existing behaviour was removed.
  As the earlier Audit fixes package did, this is stated here rather than split across modules that do not own these
  files. Owner approved: pending (raised as part of the audit follow-up).
- **`trust proxy` value changed** (`1` -> `'loopback'`, `src/app.js`): a deliberate change to how the real client IP
  is resolved behind the proxy. Stated so the change is not silent; confirm it with the spoof test below.
- **Start-up has a new refusal** (`src/config/index.js`): an undeclared `NODE_ENV` with a weak session key now stops
  the server, where before it started. Additive hardening, noted so the new refusal is not a surprise.

## Not in the demo

- **`npm run admin:unlock`** and the **`Permissions-Policy` header**: the demo is the frozen screen design; it does not
  cover command-line tools or HTTP response headers. Both come from the audit follow-up (L3, M1). The demo is not
  touched.

## Checks

- `npm run checks`: all six passed (colours, choices.js, files, commit messages, secrets, design).
- `node --check` on every touched and new file; `package.json` still parses.
- **L1 guard, five cases:** undeclared env + empty secret -> refused; development + empty -> starts; production +
  placeholder -> refused; production + strong -> starts; undeclared env + strong -> starts (as development).
- **L3:** the `Permissions-Policy` header is present on a live response, and the CSP and `X-Frame-Options` headers are
  unchanged.
- **M1, four cases:** a locked account -> unlocked, `failed_attempts` cleared, `locked_until` cleared, one `UNLOCK`
  audit row by `SYSTEM`; an already-open account -> no change; an unknown username -> error, exit 1; a malformed
  username -> error, exit 1.
- The admin sign-in flow (password then 2FA code) still completes after the changes.

## Not verified

- **M2 on the host.** `'loopback'` is correct for cPanel/Passenger, but whether a forged `X-Forwarded-For` is ignored
  depends on the web server being authoritative for the client IP. Confirm after deploy: send a request with a made-up
  `X-Forwarded-For` (for example a failed sign-in) and check the audit trail records the real IP, not the made-up one.
  If the made-up one is recorded, make Apache authoritative (`mod_remoteip`) or front the app with Cloudflare and read
  `CF-Connecting-IP`. Note: the per-account lockout protects password guessing regardless of IP.
- The full walkthrough suite on a fresh database, and CI on the branch (run them before merge).
- The `Permissions-Policy` value against every browser (it only switches off unused features).

## Files outside the package's own module

- See *Rule changes*: `src/app.js`, `src/config/index.js`, `package.json`, and the new `scripts/admin-unlock.js`.
