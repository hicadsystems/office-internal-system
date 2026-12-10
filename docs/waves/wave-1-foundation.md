# Wave 1: the foundation

Four packages. WP1 finishes accounts and security (2FA above all, and Forgot Password), WP2 fills the Static Tables
and adds settings and backups, C1 sets up CI and the owner's deploy: the three can run at the same time, once S0 (and,
for WP1 and WP2, D1) is merged. P1 builds the printouts once WP1 and D3 are merged.

Read `docs/waves/README.md` first: its rules, checks and report note are binding. The demo is frozen and the rules are
strict (owner, 10/12/2026): a rule change or a feature the demo does not show goes in the commit and in the report's
"Rule changes" and "Not in the demo" sections.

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
- `CONVENTIONS.md`: *Profile photos* and *Frontend* (photos replace avatars everywhere); `docs/design/components.md`
  (*Avatar*) and the existing `public/js/ui/avatar.js`, which already has a `src` option.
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
10. **Profile photos: photos replace avatars everywhere** (owner, 10/12/2026; `CONVENTIONS.md`, *Profile photos*). WP1
    owns user accounts, so it builds all of this, and the shared avatar component every later package uses.
    - **Upload, replace, remove**: a person does it for their own photo (signed in is enough); an administrator does it
      for any user (`admin.users`, `edit`). In the account menu a **My Photo** row opens a dialog (a sheet on a phone)
      with the current picture, Choose Photo, Remove Photo and Save; Manage Users' add and edit dialogs get a Photo row
      with Change and Remove. **Neither is in the demo** (report them under "Not in the demo").
    - **Accepted**: JPEG, PNG or WebP only, **at most 2 MB**. The type is read from the file's own bytes, never its name or
      stated type; SVG, GIF and anything else are refused (`422 PHOTO_TYPE`), as are a file over 2 MB
      (`413 PHOTO_TOO_LARGE`) and one that will not decode (`422 PHOTO_UNREADABLE`). The pixel size is capped before
      decoding.
    - **Processed on the server**: cropped to the centre square, resized, and written as a **new image** (so EXIF and every
      other metadata are stripped, and the original is never stored). Use `jimp`, which has **no native module**
      (`CONVENTIONS.md`, *Libraries*): see the owner decisions below.
    - **Stored outside the web root**: `storage/photos/` (add it to `.gitignore`), a random file name; the `users` row
      holds `photo_file` and `photo_updated_at` (migration block `01`). Writing the file and the row, and deleting the
      old file, are one safe sequence (the old file goes only after the commit).
    - **Served only to signed-in users**: `GET /api/profile/photo/:userId` (a new `src/modules/profile/` module with
      `public: true`, guarding its own routes with `requireAuth`, as `auth` does), `Cache-Control: private`,
      `X-Content-Type-Options: nosniff`, `Content-Type` of the stored format, 404 when there is none; the URL carries the
      version (`?v=<photo_updated_at>`) so a new photo shows at once. Never a static file and never under `public/`. A
      deactivated user's photo is still served (history keeps showing them). The routes to change a photo are
      `PUT` and `DELETE /api/profile/photo` (own) and `PUT` and `DELETE /api/users/:id/photo` (`admin.users`, `edit`).
    - **Audited**: `audit.record` in the same transaction for each set, replace and remove (action `PHOTO_SET`,
      `PHOTO_REMOVE`; table `users`; before and after hold only whether a photo exists, never the image or its path).
    - **One image helper** (`src/shared/image.js`: `processSquare(buffer)` checks the type from the bytes and the 2 MB and
      pixel limits, crops to the centre square, resizes and re-encodes) so that **WP3 reuses it for project logos**.
    - **One shape for a person**: a helper `src/shared/person.js` (`personDto(row)`) returns `{ id, fullName, photoUrl }`
      (`photoUrl` `null` without a photo); WP1 uses it for `/api/auth/me`, the users list and record, and the audit
      trail's "performed by", and every later package uses it for every person in its responses.
    - **The shared avatar component** (`public/js/ui/avatar.js`): written so WP3 can add `project` beside `person`
      (`avatar({ project, size })` draws a project's logo or, without one, its current avatar). It takes a person (`avatar({ person, size })`, with
      `name` and `src` still accepted), draws the photo when there is one and the initials otherwise, **same size and same
      round shape**, and falls back to the initials if the image fails to load (a listener, never an `on*=` attribute).
      `list-view.js`'s card `avatar` option takes a person. WP1 puts it on: the side menu's account button and the account
      menu, Manage Users (list and dialogs), the audit trail, and anywhere else it already draws an avatar.
    - No real person's photo in the repository, seeds, tests, fixtures or guide pictures: the walkthrough makes its test
      images itself, and demo accounts have no photo (or a generated drawing).
11. **Page size 10** (owner, 10/12/2026): **change the page size to 10** in `users.service.js`, `audit.service.js` and
    `access.service.js` (each `PAGE_SIZE = 25` in the S0 skeleton) and in the client's shared `public/js/ui/pager.js`
    (`PAGE_SIZE = 25`, which `list-view.js` also reads; fix the comments that say 25). Manage Users, Manage Roles and
    the Audit Trail are 10 a page. The demo draws 25 and stays as drawn (frozen): report it under "Not in the demo".
12. `README.md` (the demo accounts, marked development-only) and `CONVENTIONS.md`: what was built.

### Owner decisions for WP1 (profile photos), 10/12/2026: settled, nothing open
1. **The image library is `jimp`** (pure JavaScript, with its WebAssembly WebP codec): no native module (`sharp` is native
   and excluded). Add it to `package.json`, and **before relying on it prove on the host (`npm run check:host`) that it
   decodes JPEG, PNG and WebP and encodes JPEG**; if it cannot, stop and tell the owner. A native module is never added
   without a `Rule change:` line and the owner's approval.
2. **Stored as a 256 × 256 px JPEG** (quality about 85) in `storage/photos/<32 hex>.jpg`, one file a user. Transparency
   in an uploaded PNG or WebP is flattened onto a neutral grey for a photo (a project logo keeps it: WP3).
3. **`storage/photos/` is backed up with the database and restored with it** (WP2's backup and WP7's restore drill). A
   photo that is missing falls back to the initials.
4. **Migration block `01`**: `users.photo_file VARCHAR(64) NULL` and `users.photo_updated_at DATETIME NULL`.
5. **The public, self-guarded `profile` module** serves photos to signed-in users (and takes a person's own changes);
   an administrator changes another's through `admin.users` `edit`. **This is a Rule change and the report must state
   it** (the rule: every route has `requirePrivilege`; what was done instead: a `public: true` module guarding its
   routes with `requireAuth`, as `auth` does; why: the owner's decision that photos are "served only to signed-in users"
   and a Developer holds no screen privilege for them; owner approved: yes, 10/12/2026), and the commit carries a
   `Rule change:` line.
6. **No crop tool in the browser** (the server crops to the centre square) and **no upload rate limit**: not asked for;
   the owner may add them later as a stated change.
7. **Display sizes**: the existing `avatar` sizes stay (`xs` 32 px to `2xl` 80 px).

### Check
`tests/e2e/accounts-walkthrough.js` (within 5 minutes): enrolment and recovery codes; sign-in with a code and with a
recovery code (and the same recovery code refused the second time); wrong code; lockout and unlock; Forgot Password
(the code read from `storage/mail/`, a wrong code, an expired code, the same answer for an unknown username, 2FA
still asked afterwards); Reset 2FA forcing re-enrolment; re-authentication; the CSRF refusal; 403s; audit rows for
each, with no secret, code or password in any row or response. Photos: upload a JPEG, a PNG and a WebP (made by the test) and each is shown instead of the initials at desktop and phone,
light and dark, in the account button, the menu, Manage Users and the audit trail; a file over 2 MB, an SVG and a text
file named `.jpg` refused; the stored file is a square of the stored size with no EXIF (a test JPEG carrying a GPS
tag comes out without it); `GET /api/profile/photo/:id` refused (401) without a session and `/photos/...` or
`/storage/...` not served; a Developer refused (403) changing another user's photo, an administrator allowed; remove
returns the initials; audit rows for each, holding no image or path; no image bytes in any list response. Every
existing walkthrough still passes. Look at every page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP1.md`, then tell the owner. Say how WP6 calls re-authentication, and how a later package puts a person
in a response (`personDto`) and on a screen (`avatar`). Include "Rule changes" (the `profile` module's self-guarded
routes, and anything else) and "Not in the demo" (My Photo, the Photo row in Manage Users, the 10-row pages, the
avatar with a photo); the `profile` module's self-guarded routes (item 5 below) are the Rule change to report.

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
   `BACKUP_KEY` (AES-256-GCM, not the vault key) into `storage/backups/`, keeping 14 days. **The backup also holds
   `storage/photos/` (profile photos, WP1) and `storage/logos/` (project logos, WP3)** (owner, 10/12/2026): the same
   encrypted archive carries the dump and those two folders, and a restore puts them back with the database. **Never in
   it: the vault key, `.env` and any key file** (and not `storage/backups/` itself, `mail/` or `imports/`). The script
   skips a folder that does not exist yet; it e-mails the
   administrators if it fails. `docs/runbooks/database-recovery.md`: how to restore a backup, photos and logos included. Where the copy off the
   server goes is an open question: the runbook says how to copy it by hand until the owner decides.
6. **Page size 10** (owner, 10/12/2026): **change the page size to 10** in `src/modules/tables/tables.service.js`
   (`PAGE_SIZE = 25` in the S0 skeleton) and the comments that say 25 (`tables.routes.js`, `static-table.js`). Each Static
   Table is 10 rows a page; **Print List is not paged** (it prints the whole filtered list, up to the line limit). The
   client's `pager.js` is WP1's.
7. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/static-tables-walkthrough.js` (within 5 minutes): a table pages at 10 rows; add, edit, deactivate, the in-use refusal, the
`is_system` refusals, a colour picked from tokens; and a backup made and restored into an empty database on the test
machine, with a test photo and logo file restored beside it (and no `.env` or key in the archive). Every existing walkthrough still passes. Look at every page at 1440 and 390 px, light and dark.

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
5. **The 3,000-line limit** (422 asking for narrower filters). A printout holds the whole filtered list: it is not paged
   (the 10-row page is the screen's).
6. `README.md` (the printouts section and the `PDF_*` settings) and `CONVENTIONS.md`: what was built and how a module
   adds its printout.

### Check
`tests/e2e/printouts-walkthrough.js` (within 5 minutes): Print List on two tables opening in the preview with pages,
on desktop and phone; a 403 without the view privilege; the line limit. A PDF made on the host with `check:host`.
Every existing walkthrough still passes.

### Report
`docs/reports/P1.md`, then tell the owner. Say exactly how WP3 to WP8 add their printouts.
