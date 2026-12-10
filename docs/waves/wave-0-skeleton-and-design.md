# Wave 0: the deployed skeleton and the design

Six packages. S0 and D1 can run at the same time, by two developers; D2 and D3 start once D1 is merged and can run
alongside wave 1; D4 follows D2 and D3 and can run alongside waves 1 to 3; D5 closes the gaps the demo had against
the later waves and needs nothing more merged.

Read `docs/waves/README.md` first: its rules, checks and report note are binding.

> **D1 to D5 are done and the demo is frozen (owner, 10/12/2026)**, as are the design standard and the design touches
> (`docs/reports/design-standard.md`, `docs/reports/design-touches.md`). The briefs below are kept as the record of what
> each package was asked to do; they are not to be run again unless the owner asks. They describe lists of 25 a page and
> avatars with initials only: the owner's later decisions (10 rows a page, and profile photos replacing avatars) are in
> `CONVENTIONS.md` and the build briefs, and the demo stays as drawn. S0's skeleton also pages at 25 until the packages
> named in `docs/waves/wave-1-foundation.md` change it.

Common to all six:
- **CIRERMS is the standard.** Clone it (`hicadsystems/cirerms`, latest `master`) beside this repository and read its
  `CONVENTIONS.md` and `README.md`. Copy from it; do not reinvent what it already has.
- **No real data** goes into any environment in this wave. The skeleton is deployed on the real cPanel account, but
  it holds only test rows until WP1 (2FA) is merged.

---

## S0 `skeleton`: the deployed skeleton from the CIRERMS core

- **Branch:** `skeleton` · **Needs merged first:** nothing
- **AI session:** Opus 5.5, effort high · **Size:** L · **Migration block:** `00` · **Seed:** `001_access.sql`

### Read first
- `CONVENTIONS.md` in full, above all *Decisions*, *Changes from the plan*, *Folder layout*, *Migrations* and
  *Hosting*.
- `docs/PLAN.md`: sections 1 (shared cPanel), 2 (building the vault so it can move), 8 (technical conventions) and 9
  (phase 0).
- CIRERMS: `CONVENTIONS.md` (*Folder layout*, *Backend layering*, *Migrations*, *Frontend*, *Access, audit and
  modules*), `src/` and `public/` for the files listed below.

### Build
1. **The repository**, laid out as `CONVENTIONS.md` *Folder layout*, with `package.json` named `ois` and `express` at `^5.3.0`, the CIRERMS
   scripts that apply (`start`, `dev`, `migrate*`, `seed`, `css:*`, `icons:build`, `demo:build`) and the new ones
   (`admin:create`, `vault:keygen`, `check:host`, `cron:daily`, `cron:backup`).
2. **Copy the CIRERMS core**: `migrate.js`; `src/server.js`, `app.js`, `config/`; `src/db/index.js` and `migrator.js`;
   `src/middleware/` (auth, access, error); `src/shared/` (audit, password, errors, dates, excel, mail, settings);
   `src/modules/index.js` and the modules `auth`, `access`, `audit`, `users`, `settings`, `tables` (with an empty
   `TABLES` list), `lookups` and `dashboard` (an empty page); `public/` (index.html, app.html, `js/core/`, `js/shell/`,
   `js/ui/`, `css/`); `tailwind.config.js`; `scripts/build-icons.js`; `docs/design/build-demo.js`; the walkthrough
   helpers. Leave out everything navy and the rating search select (`CONVENTIONS.md`, *Not carried over*). Printouts
   and the PDF preview arrive with P1, Forgot Password with WP1, the installable app with X1, the user guide with G1
   and the handbook with K1: leave them out here so each comes with its own package. Copy
   `public/js/core/choices.js` exactly as it is. Port the copied server code from Express 4 to Express 5 as
   `CONVENTIONS.md` *Express 5* says.
3. **Accounts stand alone**: `users.username` (unique), `full_name` (required), `email`, `role_id`, `is_active`,
   `must_change_password`. Write fresh migrations in block `00` (users, roles and privileges, user sessions, audit
   trail, settings, `job_runs`); do not copy CIRERMS's migration history.
4. **Cookies and CSRF**: the session cookie is `HttpOnly`, `SameSite=Strict`, and `Secure` in production; the server
   refuses a changing request without `X-Requested-With: ois`, and `js/core/api.js` sends it.
5. **Demo seeds are development-only**: the migrator runs `src/db/seeds/demo/` only when `NODE_ENV` is not
   `production`. `001_access.sql` seeds the Administrator (full access) and Developer roles; a demo administrator goes
   in `demo/001_access.sql`. `npm run admin:create` makes the first production administrator (it asks for username,
   full name and e-mail, and prints a one-time password once).
6. **The crypto core**: `src/shared/crypto/key-provider.js` (`currentVersion()`, `getKey(version)`, reading
   `VAULT_KEY_FILE` or `VAULT_KEY_<n>`; it refuses to start in production without a key) and
   `src/shared/crypto/aes-gcm.js` (`encrypt(plaintext)` returning `{ keyVersion, iv, tag, ciphertext }`, and
   `decrypt`). `npm run vault:keygen` writes a new key file. Nothing else reads the key.
7. **The daily jobs**: `src/shared/jobs` (`register(name, run)`, `runDue({ today })`, a `job_runs` row per job and
   day so a second run sends nothing twice) and `scripts/cron/daily.js`, with one job, `system.heartbeat`, that
   e-mails the administrators a one-line "the daily jobs ran" note.
8. **The host check**: `npm run check:host` prints the Node version and checks a database query, a session row
   written and read, one e-mail sent, an encrypt and decrypt with the key from its intended location, and one
   one-page PDF made by Chromium (`puppeteer-core` and `@sparticuz/chromium`, unpacked into `PDF_TEMP_DIR` inside
   the app). It prints no secret.
9. **Deploy it to the cPanel account**: the Node.js app, its database, its variables, the key file, the daily cron
   job and the SMTP mailbox. Sign in works; a session survives an app restart; the cron job's e-mail arrives;
   `check:host` passes on the host.
10. **Find out what the host allows** and write it in `docs/runbooks/hosting.md`: the Node version; whether a terminal
    exists (and, if not, how migrations run); cron's shortest interval; SMTP limits; what cPanel's backups include
    (the home folder? the key file?) and whether the key can sit outside them; whether the app can be limited by IP
    (IP Blocker or `.htaccess`) or put behind Cloudflare Access; how Passenger restarts the app; whether Chromium runs
    within the host's memory and process limits (if not, stop and tell the owner: P1 depends on it); whether SSH or
    cPanel's Git deployment is available (C1's deploy workflow uses one). Write `docs/runbooks/deployment.md` (how to
    deploy and roll back).
11. **Placeholder look**: CIRERMS's token names with neutral placeholder values until D1 is merged; then D1's values.
12. `README.md` and `CONVENTIONS.md`: what was built, the host's answers.

### Check
`tests/e2e/skeleton-walkthrough.js` (within 5 minutes): sign in, the forced password change, sign out, a 403 for a
screen without the grant, the lock, audit rows for sign-in and sign-out, the CSRF refusal, and no demo account after
seeding with `NODE_ENV=production`. Look at the sign-in page and the shell at 1440 and 390 px, light and dark, and at
820 and 1024 px: the menu is folded at 820 and open at 1024 (it folds by itself below 1000 px, opens over the page when
asked and is not remembered there; `CONVENTIONS.md` *Frontend*).

### Report
`docs/reports/S0.md`, then tell the owner. Include the host's answers (item 10) and anything the host refused.

---

## D1 `design-foundation`: the look and the first pages

- **Branch:** `design-foundation` · **Needs merged first:** nothing
- **AI session:** Sonnet 5.5, effort medium · **Size:** L · **Migration block:** none · **Seed:** none

### Read first
- `docs/PLAN.md`: sections 3 (core model), 4 (entities), 5 (lookups) and 6 (users, roles and access).
- `CONVENTIONS.md`: *Frontend*, *Sign-in and 2FA*.
- CIRERMS: `docs/design/README.md`, `docs/design/components.md` and `docs/design/demo.html` (open it in a browser):
  the way a design demo is built, explained and approved.

### Build (design only: change only `docs/design/`)
1. **The look**: the company's palette as the CIRERMS tokens (light and dark, no white, each text pair with its
   contrast ratio), the logo, the sign-in page. Offer the owner two palettes if no brand colours are given.
2. **The shell**: the rail grouped by area (Work: Dashboard, Projects, Clients, Works Done, Tasks; Hosting: Servers,
   Domains; Vault; Administration: Users, Roles, Audit Trail, Static Tables, Settings), the top bar with Ctrl K, the
   phone header, bottom bar and More sheet. The menu folds to icons by itself below 1000 px and opens over the page
   (`CONVENTIONS.md` *Frontend*).
3. **Accounts**: sign in, the 2FA step (code or recovery code), first sign-in (change password, then enrol: the QR
   picture, the secret as text, the ten recovery codes shown once with Copy and Download), the lock, Manage Users
   (with Reset 2FA and the "fewer than two administrators with 2FA" warning), Manage Roles, Audit Trail, Settings;
   Forgot Password (ask for a code; enter the code and a new password; the note that 2FA is still needed to sign in).
4. **Static Tables**: the list and its dialog for a table with a category, a colour and `is_system` rows.
5. **Projects**: the list (filters: status, client, type, lead), New Project, the project's record with its tabs
   (Overview, Members, Repos, Stack, Environments and deployments, Links, Activity), Clients and their contacts,
   Works Done, a Legacy stub, the "reopen a completed project" confirmation.
6. **Hosting**: Servers (with "What runs here"), a server's record, Domains with expiry pills (30 and 7 days) and the
   Log Deployment dialog on an environment.
7. **Around the pages**: the Print and Export buttons where D3's printouts and the exports belong; the offline page,
   the offline banner and the update banner (for X1); the guide's Ctrl+H panel and its Back to Guide chip (for G1).
8. **Every page in both layouts and both themes**, with its empty, loading and error states, every dialog,
   confirmation and toast. `docs/design/README.md` explains each page; `components.md` names the kit parts used.
9. `npm run demo:build` rebuilds the demo.

### Check
Open `docs/design/demo.html` at 1440 and 390 px, light and dark: every page reachable, nothing cut off, nothing
scrolling sideways, no white or hex in the markup.

### Report
`docs/reports/D1.md`, then tell the owner. List every question the plan did not answer and what the demo assumes.

---

## D2 `design-vault-tasks`: the vault and tasks pages

- **Branch:** `design-vault-tasks` · **Needs merged first:** D1
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** none · **Seed:** none

### Read first
- `docs/PLAN.md`: sections 2 and 7 (the vault), 4 (the Tasks and Task comments rows) and 9 (phase 4).
- `CONVENTIONS.md`: *The vault*, *Frontend* (secrets on screen).
- D1's demo and `docs/reports/D1.md`.

### Build (design only)
1. **The vault**: secrets by scope (a project's Secrets tab, an environment's, a server's, Company Secrets for
   administrators); the masked list (label, type, scope, last rotated; never a value); Add and Edit per template
   (VPS, cPanel, Database, Generic); the re-authentication dialog; the revealed value in the secret's dialog with Copy;
   Mark Rotated; Wipe (a confirmation that says the value cannot be recovered); Grants (grant production access to a
   member, with an optional expiry; revoke); the "not allowed" state for a production secret; the offboarding report
   (a person, then the secrets they revealed, each with its last reveal and whether it was rotated since).
2. **Tasks**: the board (columns by status, grouped by category), the list (25 a page, filters: project, assignee,
   status, priority, type), My Tasks, the task's dialog (key such as ACME-42, fields, subtasks one level deep,
   comments with @mentions, activity), New Task, moving a task on a phone (a Move menu, not dragging).
3. Both layouts and both themes, every state, as D1. `npm run demo:build`.

### Check
As D1.

### Report
`docs/reports/D2.md`, then tell the owner.

---

## D3 `design-printouts`: the printouts (design only)

- **Branch:** `design-printouts` · **Needs merged first:** D1
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md`: *Printouts*.
- CIRERMS: `docs/design/printouts/` in full (the templates, partials, `printout.css`, `helpers.js`, fonts, the
  `.sample.json` files and `render.js`) and its wave P brief (`docs/waves/wave-P-printouts.md`, package D4): the way a
  printout is designed, sampled and approved.
- D1's demo (the look and the logo) and `docs/PLAN.md` section 4 (the fields each printout carries).

### Build (design only: change only `docs/design/printouts/` and its section of `docs/design/README.md`)
1. **The shared parts**, from CIRERMS's and in the company's look: `head`, `header` (logo, title, filters),
   `facts`, `datatable`, the footer (generated by, when, page n of m), `printout.css` and the fonts (kept in the
   folder: nothing fetched from the internet).
2. **The templates**, each with a `<name>.sample.json` of realistic invented data and its sample PDF:
   `static-table-list`; `project-sheet` (details, members, repos, stack, links, and the environments with their last
   deployment); `works-done-report` (filters: year, client, type); `server-sheet` (what runs here);
   `renewals-report` (domains, hand-renewed SSL and servers due, by date); `offboarding-checklist` (a person, the
   secrets they revealed by label and scope, last reveal, rotated since, a tick column; **never a value**);
   `task-report` (the filtered list, grouped by project).
3. Portrait or landscape per template, at most 3,000 lines, "N/A" in facts and "-" in tables when empty, dates
   `dd/mm/yyyy`.
4. `npm run printouts:render` renders every sample to `docs/design/printouts/pdf/`.
5. `docs/design/README.md`: a section per printout (what it is for, which screen prints it, its data shape).

### Check
Every sample renders; every PDF opened and looked at, in print and on screen. No secret-looking value anywhere in
the samples.

### Report
`docs/reports/D3.md`, then tell the owner.

---

## D4 `design-sprints-time-billing`: the sprints, time and billing pages and their printouts

- **Branch:** `design-sprints-time-billing` · **Needs merged first:** D2, D3
- **AI session:** Sonnet 5.5, effort medium · **Size:** L · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md`: *Sprints, time and billing*, *Printouts*.
- The WP9, WP10 and WP11 briefs (`wave-4-tasks-sprints-time-billing.md`): what each page must do.
- D2's demo (the board, the list, the task's dialog) and D3's printouts, with `docs/reports/D2.md` and
  `docs/reports/D3.md`.

### Build (design only: change only `docs/design/`)
1. **The rail**: Backlog and Sprints, My Time and Team Time under Work; a Billing group (Invoices; Rates and Billing
   Details) that only administrators see.
2. **Sprints**: the backlog page (a project's active sprint, planned sprints and backlog, with counts and points), New
   and Edit Sprint, Start, Complete (where the unfinished tasks go), the sprint's dialog with its burndown, the board's
   Sprint filter, points on a card and in the task's dialog.
3. **Time**: My Time (a week on a desktop, a day on a phone, with totals), the running timer, Log Time, the task's
   Time tab, Team Time with its totals.
4. **Billing**: Invoices (status pills: Draft, Issued, Part Paid, Paid, Overdue, Void); the invoice's dialog as a
   draft (the Add Time picker grouped by person, fixed lines, Preview, Issue) and once issued (Record Payment, E-mail
   Invoice with its address confirmation, Void with a reason); Rates and Billing Details (a client's bill-to text,
   invoice e-mail and rate history; a project's rates and per-person rates). Money right-aligned, with the currency
   code, two decimals and thousands separators.
5. **Printouts**, D3's way (in `docs/design/printouts/`, each with a `.sample.json` of invented data and its sample
   PDF): `sprint-report`; `timesheet`; `invoice` (with its optional time appendix, and DRAFT and VOID markings);
   `billing-report`.
6. Both layouts and both themes, every state, as D1. `npm run demo:build` and `npm run printouts:render`.

### Check
As D1 and D3.

### Report
`docs/reports/D4.md`, then tell the owner.

---

## D5 `design-gaps`: the demo's missing pages and flows

- **Branch:** `design-gaps` · **Needs merged first:** nothing (D1 to D4 are merged)
- **AI session:** Sonnet 5.5, effort medium · **Size:** L · **Migration block:** none · **Seed:** none

### Read first
- `docs/design/README.md` (the demo and its pages), `docs/PLAN.md` and the briefs of WP5, WP7 and WP12, and every
  report note so far.
- Another design branch (`design-standard`) changes the palette, the kit's list (`demo/01-kit.js`), `demo/85-billing.js`
  and the printouts at the same time: do not edit those files; put new pages in new files under `docs/design/demo/`.

### Build (design only: change only `docs/design/` and, where a brief must point at a new demo page, `docs/waves/`)
1. **Imports** (WP5): clients, projects and servers; template, upload, review with each row's errors, import the valid
   rows, result. Administrators only.
2. **Vault operations** (WP7): the one-time password import (template and scope mapping, a masked preview, the closing
   checklist), the restore drill record with its 90-day warning, and the key custodians as names and dates. Never a
   secret value.
3. **The dashboard** (WP12): every tile of its brief, each opening its filtered list; the Developer's without the
   administrators' tiles; a dense grid, not a stack of cards, on a phone.
4. **Exports** (WP12): Excel and CSV on every list the brief names.
5. **E-mails**: every message the system sends, as the recipient sees it; never a secret in a subject.
6. **Flows**: a new project through to the offboarding report, and a task through to Record Payment, as an
   administrator and a developer, with no dead end; Ctrl K finds environment URLs and server IPs.
7. Both layouts and both themes, every state. `npm run demo:build`.

### Check
Every demo route at 1440 and 390 px, light and dark, both roles: no sideways scroll and no script error; both journeys
driven end to end at both widths.

### Report
`docs/reports/D5.md`, then tell the owner. It lists what was added for each gap, what was left for the billing file's
branch, and that `demo.html` is rebuilt after both design branches merge.
