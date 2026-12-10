# Wave 1: the foundation

Four packages. WP1 finishes accounts and security (2FA above all, and Forgot Password), WP2 fills the Static Tables
and adds settings and backups, C1 sets up CI and the owner's deploy: the three can run at the same time, once S0 (and,
for WP1 and WP2, D1) is merged. P1 builds the printouts once WP1 and D3 are merged.

Read `docs/waves/README.md` first: its rules, checks and report note are binding.

Common to all four:
- S0 copied CIRERMS's auth, users, access, audit, settings and tables modules. Finish and adapt them; do not rewrite
  them. `docs/reports/S0.md` says what came across and what the host allows.
- **After this wave, real accounts may be made in production**, so nothing here may weaken sign-in: no debug route, no
  bypass for tests in production code, no demo secret outside `src/db/seeds/demo/`.

---

## WP1 `accounts`: accounts and security

- **Branch:** `accounts` · **Needs merged first:** S0, D1
- **AI session:** Opus 5.5, effort high · **Size:** L · **Migration block:** `01` · **Seed:** `002_accounts.sql`

### Read first
- `docs/PLAN.md`: section 6 (users, roles and access) and section 1 (public by default).
- `CONVENTIONS.md`: *Sign-in and 2FA*, *Access, audit and modules*, *API* (CSRF).
- D1's demo: sign in, the 2FA step, first sign-in, Forgot Password, the lock, Manage Users, Manage Roles, Audit
  Trail, Settings; and `docs/design/README.md` for those pages.
- CIRERMS: `src/modules/auth/` (`auth.throttle.js`, `auth.reset.js` and `auth.mail.js` above all),
  `src/modules/users/`, `src/shared/password.js`, and its wave V brief (`docs/waves/wave-V-handbook-and-password.md`,
  package K2: Forgot Password).

### Build (as the demo shows)
1. **2FA (TOTP, `otplib`)** for every user. First sign-in: change the one-time password, then enrol (QR picture from
   `qrcode`, the secret as text, a code to confirm) and receive ten recovery codes, shown once. The TOTP secret is
   encrypted through `src/shared/crypto/aes-gcm.js`; recovery codes are kept only as hashes and each works once. No
   screen or route is reachable before enrolment, as CIRERMS does for the password change.
2. **Sign-in**: username and password, then a code or a recovery code; the session row is made only after both. The
   same answer for a wrong username and a wrong password. Using a recovery code is audited and tells the person how
   many are left.
3. **Throttle and lockout**: CIRERMS's throttle, plus a lockout after `auth.lockout_attempts` failures for
   `auth.lockout_minutes` (placeholders 5 and 15, as settings). A locked account shows when it opens again; an
   administrator can unlock it. Failed sign-ins and lockouts are audited.
4. **Forgot Password** (CIRERMS's K2, copied): `POST /api/auth/forgot-password` and `reset-password`, public and
   throttled; a 6-digit code e-mailed to the account's address, kept only as an HMAC, valid 10 minutes and once,
   5 wrong tries, 3 codes an account an hour; the same answer whatever the username; a success ends every session
   and is audited. **It resets the password only**: signing in afterwards still needs the 2FA code, and the page says
   so; a lost 2FA device goes to an administrator. No code is ever logged or audited.
5. **Re-authentication**: `POST /api/auth/confirm` (password or 2FA code) stamps `user_sessions.confirmed_at`, for the
   vault (WP6). A shared dialog in `js/shell/` asks for it.
6. **Manage Users** (screens `admin.users`): add (one-time password shown once), edit, deactivate (ends their
   sessions), Reset Password, **Reset 2FA** (audited; ends their sessions; they enrol again at next sign-in), Unlock;
   the warning when fewer than two active administrators have 2FA. CIRERMS's guards stay (`SELF_DEACTIVATE`,
   `LAST_ADMIN`, ...).
7. **Manage Roles** (`admin.roles`), **Audit Trail** (`admin.audit`) and **Change Password**: as CIRERMS, working on
   standalone accounts. The audit trail's drop list covers every field `CONVENTIONS.md` names.
8. **Sessions**: idle lock (`SESSION_IDLE_MINUTES`), sign-out ends the row, a password change ends the person's other
   sessions.
9. Seeds: `002_accounts.sql` (the settings rows; no grants to Developer on administration screens);
   `demo/002_accounts.sql`: demo accounts `admin`, `lead1`, `dev1`, `dev2` with demo passwords, demo e-mail addresses
   and **fixed demo TOTP secrets** the walkthroughs use (development only), and one locked and one inactive account.
10. `README.md` (the demo accounts, marked development-only) and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/accounts-walkthrough.js` (within 5 minutes): enrolment and recovery codes; sign-in with a code and with a
recovery code (and the same recovery code refused the second time); wrong code; lockout and unlock; Forgot Password
(the code read from `storage/mail/`, a wrong code, an expired code, the same answer for an unknown username, 2FA
still asked afterwards); Reset 2FA forcing re-enrolment; re-authentication; the CSRF refusal; 403s; audit rows for
each, with no secret, code or password in any row or response. Every existing walkthrough still passes. Look at every
page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP1.md`, then tell the owner. Say how WP6 calls re-authentication.

---

## WP2 `static-tables`: Static Tables, settings and backups

- **Branch:** `static-tables` · **Needs merged first:** S0, D1
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** `02` · **Seed:** `003_lookups.sql`

### Read first
- `docs/PLAN.md`: section 5 (lookup tables), section 1 (backups) and section 8 (Backups, Email).
- `CONVENTIONS.md`: *Database* (lookup tables), *Access, audit and modules* (Static Tables, Settings), *Hosting*.
- D1's demo: Static Tables and Settings. CIRERMS: `src/modules/tables/` (`tables.config.js`), `src/modules/settings/`.
- D5's demo: Settings gains `vault.drill_days` (placeholder 90, the age after which the restore drill is overdue; see
  `docs/design/README.md`, *The gaps closed (D5)*).

### Build (as the demo shows)
1. **The lookup tables** as `CONVENTIONS.md` *Database* lists them, each with `code`, `name`, `color` (a token name),
   `sort_order`, `is_active`, `is_system` and its own columns, in CIRERMS's Static Tables engine (`tables.<slug>`):
   project statuses, task statuses, environment types, tech stack, project types, engagement types, deployment
   statuses, task types, task priorities. A `color` is picked from the token names, never typed.
2. **`is_system` rows** cannot be deleted, and their code and category cannot change (409 with a code). The rows the
   code depends on are seeded as system rows: one status per category, the Legacy status, the Live and Staging
   environment types (Live with `is_production = 1`).
3. **Seeds**: `003_lookups.sql` with realistic starting values (for example tech stack: Laravel, React, Node.js,
   MySQL, cPanel; engagement types: New, Improvement, Migration, Maintenance).
4. **Settings**: the Settings page (from CIRERMS) shows every group; WP1's and later packages' settings appear there
   from their seeds, `system.time_zone` included (the printouts' footer reads it).
5. **Nightly backup**: `scripts/cron/backup.js` runs `mysqldump`, compresses the dump and encrypts it with
   `BACKUP_KEY` (AES-256-GCM, not the vault key) into `storage/backups/`, keeping 14 days; it e-mails the
   administrators if it fails. `docs/runbooks/database-recovery.md`: how to restore a backup. Where the copy off the
   server goes is an open question: the runbook says how to copy it by hand until the owner decides.
6. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/static-tables-walkthrough.js` (within 5 minutes): add, edit, deactivate, the in-use refusal, the
`is_system` refusals, a colour picked from tokens; and a backup made and restored into an empty database on the test
machine. Every existing walkthrough still passes. Look at every page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP2.md`, then tell the owner.

---

## C1 `ci`: CI on every push, and the owner's deploy

- **Branch:** `ci` · **Needs merged first:** S0
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md`: *CI and deployment*, and the owner's rules in `docs/waves/README.md` (the checks enforce them).
- `docs/runbooks/hosting.md` and `docs/runbooks/deployment.md` (S0): how the host is reached.
- `docs/waves/README.md`, section 3: the checks the administrator runs by hand today.

### Build
1. **`.github/workflows/ci.yml`**, on every push to every branch:
   - `npm ci`, then the rule checks in `scripts/checks/` (plain Node scripts, each runnable on a laptop too): no white,
     hex, `rgb()` or Tailwind palette colour in `public/` outside `public/css/input.css` and the manifest;
     `public/js/core/choices.js` identical to `master`'s; no `.env`, key file, backup or dump in the tree; no
     Co-Authored-By or session-link line in the branch's commit messages; no forbidden tool name in them, read from the
     repository variable `FORBIDDEN_WORDS` (the owner sets it; the names are never written in the code); a secret
     scan of the branch's changes.
   - MySQL 8 as a service, a fresh database (`migrate:fresh`, demo seeds) and every `tests/e2e/*-walkthrough.js`, each
     as its own job with Playwright's Chromium, each failing over 5 minutes; the test vault key is made in the job.
   - A summary of which check failed and why, readable without opening the logs.
2. **`.github/workflows/deploy.yml`**, started only by the owner (`workflow_dispatch`) from `master`, behind a GitHub
   environment the owner approves: deploy to the cPanel account by the method `docs/runbooks/hosting.md` names (SSH or
   cPanel's Git deployment), `npm ci --omit=dev`, `npm run migrate:up`, restart the app, then `npm run check:host`;
   on a failure, stop and say how to roll back (`docs/runbooks/deployment.md`). Its credentials are environment
   secrets, never in the repository. If the host allows neither method, build the workflow up to the deploy step,
   and say so in the report.
3. `README.md` (CI and the deploy, in short) and `CONVENTIONS.md`: what was built; `docs/runbooks/deployment.md`:
   the deploy workflow.

### Check
Push a throwaway branch that breaks each rule once (a hex colour, a change to `choices.js`, a `.env`, a commit line
with Co-Authored-By) and show each run failing on that check alone, then a clean branch passing; delete the
throwaway branch. The deploy workflow run once against the host if the owner allows, otherwise dry-run.

### Report
`docs/reports/C1.md`, then tell the owner, with the variable and environment secrets the owner must set.

---

## P1 `printouts`: the renderer, the preview and Print List

- **Branch:** `printouts` · **Needs merged first:** WP1, D3
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md`: *Printouts*, *Frontend* (the preview).
- D3's templates in `docs/design/printouts/` and `docs/reports/D3.md`; `docs/runbooks/hosting.md` (Chromium on the
  host).
- CIRERMS: `src/shared/printouts/`, `src/templates/printouts/`, `public/js/ui/pdf-preview.js`, `public/vendor/pdfjs/`,
  the Static Tables' Print List, and its wave P brief (package WP13).

### Build
1. **The renderer** (`src/shared/printouts/`, copied from CIRERMS): `renderPdf(template, data, { landscape })`
   returns a Buffer; the `PDF_*` settings in `.env.example`; a pool of tabs, an idle close and a restart after many
   PDFs, as CIRERMS; `PDF_TEMP_DIR` inside the app on the host.
2. **The templates** from D3 copied into `src/templates/printouts/`, with the footer's time in `system.time_zone`.
3. **The preview** (`public/js/ui/pdf-preview.js` and PDF.js in `public/vendor/pdfjs/`, from CIRERMS): the PDF in the
   browser's own viewer with its toolbar hidden where it can show one inline, the pages drawn on phones; Close,
   Download PDF, Print; the CSP's `frame-src` and `worker-src` as CIRERMS.
4. **Print List** on every Static Table (`GET /api/tables/<slug>/print?q=&status=`, the `static-table-list`
   template, the table's view privilege).
5. **The 3,000-line limit** (422 asking for narrower filters).
6. `README.md` (the printouts section and the `PDF_*` settings) and `CONVENTIONS.md`: what was built and how a module
   adds its printout.

### Check
`tests/e2e/printouts-walkthrough.js` (within 5 minutes): Print List on two tables opening in the preview with pages,
on desktop and phone; a 403 without the view privilege; the line limit. A PDF made on the host with `check:host`.
Every existing walkthrough still passes.

### Report
`docs/reports/P1.md`, then tell the owner. Say exactly how WP3 to WP8 add their printouts.
