# Office Internal System — Conventions

The company's internal system for projects, hosting, credentials, tasks, sprints, time and billing: a Node/Express +
vanilla JS SPA on MySQL.
**CIRERMS is the standard for every job** (owner, 03/12/2026): its conventions, layout, core code and way of working
apply here unless this file says otherwise. Where the plan (`docs/PLAN.md`, Revision 2) and this file differ, this
file wins; the differences are listed under *Changes from the plan*.

## Decisions

| Topic | Decision |
|---|---|
| Stack | HTML / Tailwind CSS v3 / vanilla JS ES modules (SPA) + Node.js 20 (CommonJS) / Express 5 (CIRERMS is on Express 4: port what is copied, see *Express 5*) |
| Libraries | CIRERMS's: `mysql2` (parameterised SQL, no ORM), `bcryptjs` + `jsonwebtoken` (auth), `helmet`, `exceljs` (exports and imports), `nodemailer`, `handlebars` + `puppeteer-core` + `@sparticuz/chromium` (printouts), `pdfjs-dist` (the PDF preview on phones), `dotenv`; for development `tailwindcss`, `lucide-static`, `marked` and `docx` (the guide and handbook books). Added here: `otplib` (2FA codes), `qrcode` (the 2FA enrolment picture) and `express-rate-limit` (sign-in and reveal limits) and `jimp` (profile photos and project logos: pure JavaScript with a WebAssembly WebP codec, owner, 10/12/2026). No native modules (they rarely build on shared hosting): AES-256-GCM is Node's own `crypto`, and Chromium is a prebuilt browser, which S0 checks runs on the host |
| Starting point | The non-domain core of CIRERMS, copied in package S0: config, database layer and migrator, middleware, shared helpers, the module loader, auth, access, audit, users, Static Tables, lookups, settings, the shell, the component kit and the test harness. Later packages copy CIRERMS's printouts (P1), Forgot Password (WP1), installable app (X1), user guide (G1) and handbook (K1). Nothing navy-specific comes across |
| Frontend | `public/`, with the pre-compiled `public/css/output.css` so no build step is needed to run |
| Backend | `src/`: everything server-side lives here; nothing at the project root except entry and config files |
| Serving | Express serves `public/` and `/api` from one process: a cPanel Node.js app (Passenger) now, a VPS later. Docker is for local development only |
| Hosting | Shared cPanel for now; a VPS is possible later, so nothing in the code depends on cPanel (see *Hosting*) |
| Database | MySQL 8 (or the host's MariaDB 10.11+). All SQL stays in `*.repo.js`. No stored procedures, functions, triggers or views: logic is code in `*.service.js` |
| Organisation | Module-first: one folder per sidebar menu |
| Look and feel | **The approved slate look and the grey OIS mark (owner, 09/12/2026).** The design demo (`docs/design/demo.html`, built from `docs/design/demo-src.html` and `docs/design/demo/`) is the design standard: a screen is built to match it, and where the two differ the code is wrong, not the demo. Its colours live in `docs/design/tokens.css`, the only place a colour is defined; `public/css/input.css` imports that file and defines none, and `npm run design:check` fails if it does. A design change goes into `docs/design` first, the owner approves it, and then it is built. CIRERMS's rules apply: tokens only, no white, light and dark mode, rounded corners, soft shadows, Lucide icons. Text never stretches vertically (see *Frontend*). **The printouts follow the CIRERMS printout house style, in teal (owner, 10/12/2026); the app and the demo stay slate.** In `docs/design/printouts/printout.css`, `helpers.js` and the footer partial only (`tokens.css` is unchanged): brand teal `#18756d` for rules, headings, table-head text and figures, dark teal `#0f333d` for the title and grand total, accent `#5fd0c6` for the heading bar, note edge and a second chart series (never text on white: 1.85:1), ink `#0b1824`. No filled bands: no coloured table heads, header blocks or rows. The mark stays the approved grey |
| Auth | As CIRERMS: a JWT in an HttpOnly cookie naming a `user_sessions` row, so a session can be signed out, locked and refused; sessions live in MySQL, so a restart signs nobody out. **Plus 2FA (TOTP) for every user from the first release**, with recovery codes, and CIRERMS's Forgot Password by e-mailed code. Cookies are `HttpOnly`, `Secure` in production and `SameSite=Strict` |
| Accounts | Accounts stand alone: `users.username` (unique), `users.full_name`, `users.email`. Each user has one role; a role holds privileges, each one action on one screen. Seeded roles: Administrator (full access) and Developer |
| Vault | Built in-house with the full feature set from the start, so a move to a VPS needs no vault rework (see *The vault*) |
| Tasks | Built in-house (owner, 03/12/2026), not adopted from Jira, Linear or Plane |
| Sprints, time, billing | Built in-house (owner, 03/12/2026): sprints and the backlog (WP9), time tracking (WP10), and rates, invoices and payments (WP11), designed by D4 (see *Sprints, time and billing*) |
| Beyond the plan, in scope | CI on every push (C1; deploys stay by hand, owner 10/12/2026); printouts as PDFs with the in-app preview (D3, P1); Forgot Password (WP1); the installable app (X1); the user guide in the app and as a PDF book (G1, G2); the technical handbook as one Word file and one PDF (K1); sprints, time tracking and billing (D4, WP9 to WP11). All built the CIRERMS way |
| Name | **Office Internal System**, short name **OIS** (owner, 03/12/2026): `ois` in the package, the database and the request header. The repository is `hicadsystems/office-internal-system` |
| The demo is frozen | **The demo build is finished (owner, 10/12/2026).** The design phase is closed: `docs/design/demo.html`, the printout designs (`docs/design/printouts/`) and `docs/design/tokens.css` are the approved standard (D1 to D5, the design standard and the design touches are done). Nobody changes them unless the owner asks, and any change is stated as under *Strict rules* below |
| Strict rules | **Every rule in `CLAUDE.md`, this file, `docs/waves/README.md` and the package briefs is binding (owner, 10/12/2026).** A package that changes a rule, bends one or departs from one **must say so**: a commit line starting `Rule change:` on the commit that does it, and a "Rule changes" section in its report (the rule, what was done instead, why, whether the owner approved it). A report with none says "Rule changes: none". No silent deviation: work that departs from a rule without saying so is not accepted for merge. The reviewer checks for it (`docs/waves/README.md`, section 5) |
| Built but not in the demo | The demo is the standard, but some agreed features are not in it (the owner's photos replacing avatars, and 10 rows a page, for two). A package that builds something the demo does not show, or builds it differently, says so in its report's "Not in the demo" section: each item, and why it was done anyway (the decision, rule or brief it comes from). A report with none says "Not in the demo: none" |
| Profile photos | **Photos replace avatars everywhere (owner, 10/12/2026).** A user can upload a real profile photo; once they have one it is drawn instead of their initials everywhere a person is shown (see *Frontend*). Built in WP1 (accounts), which owns users. **Settled by the owner, 10/12/2026:** image library `jimp` (no native module); stored as a 256 px JPEG in `storage/photos/`; read through the public, self-guarded `profile` module, which WP1 states as a Rule change in its report; backed up with the database |
| Project logos | **A project's logo is its avatar everywhere (owner, 10/12/2026).** New Project and Edit Project take an optional logo; once a project has one it replaces the project's initials or icon avatar everywhere a project is shown (see *Frontend*, *Project logos*). Built in WP3 (projects). **Settled by the owner, 10/12/2026:** JPEG, PNG or WebP only (no SVG); only the project's lead and administrators may change it; stored as a 256 px PNG or WebP keeping transparency (never flattened); no logo on the printouts for now (frozen; added later only as a stated change the owner asks for); `storage/logos/` backed up with the database |
| Page size | **10 rows a page everywhere (owner, 10/12/2026)**, on the server and in the browser; exports are not paged (see *API*). **One stated exception (owner, 10/12/2026): the task board's columns are not paged**: a board is seen whole, each column shows all its tasks. The task lists and the backlog stay paged at 10. The guide's search shows at most 10 results |
| Current focus | The demo is frozen. Wave 0's design packages are done; the build packages (S0's merge, then wave 1) come next |

### Changes from the plan

The plan (Revision 2) was written before CIRERMS was named the standard. These points follow CIRERMS instead:

| Plan said | Now | Why |
|---|---|---|
| UUID v7 keys stored as `BINARY(16)` | `id INT UNSIGNED AUTO_INCREMENT` | The CIRERMS database convention; nothing here needs keys made outside the database |
| Roles are a code enum (Admin, Dev, Viewer unused) | Roles and privileges are tables, managed in Manage Roles; Administrator and Developer are seeded. A Viewer role can be added there later | The CIRERMS access model; privileges per screen hide what a person may not do |
| Plain JS or Preact, decided in phase 0 | Vanilla JS with the CIRERMS component kit | Decided by the standard |
| Plain SQL files or Knex | The CIRERMS migrator (`migrate.js`) | Decided by the standard |
| Sessions in MySQL | A JWT cookie naming a `user_sessions` row (also in MySQL) | The CIRERMS session model; same effect |
| Two logs: an activity trail and an audit log | One `audit_trail`, read two ways: the record's Activity tab (projects and tasks, plain words) and the Audit Trail screen (everything). Vault, sign-in and role rows never show on an Activity tab | One append-only trail, written in the same transaction as the change |
| `label` on lookup rows | `name`, with `code`, `color`, `sort_order`, `is_active`, `is_system` | The CIRERMS lookup convention |
| Project membership built in phase 1 | Built with projects (WP3) | `project_members` needs the `projects` table |
| Tasks: build or adopt, decided at phase 4 | Built (WP8) | The owner's decision, 03/12/2026 |
| Exports only (phase 5) | Exports, and printouts from P1 on | Brought into scope by the owner, 03/12/2026, with CI, the installable app, the user guide and the handbook |
| A task board is enough: no sprints, time tracking or billing (section 10) | Sprints (WP9), time tracking (WP10) and billing (WP11), designed by D4 | Brought into scope by the owner, 03/12/2026 |
| D1's teal palette and mark were proposed, the live code kept S0's slate grey until approval, and the demo was built from the code | The slate look and the grey OIS mark are approved, and the demo is the standard: `docs/design/tokens.css` holds the colours, `input.css` imports them, and the code follows the demo (never the other way round) | The owner's decision, 09/12/2026 |
| The demo's account menu was a centred dialog | It is the live app's menu: a popover above the account button on a desktop, a sheet on a phone (`ui/menu.js`, variant `account`); the demo now holds it, with the rows later packages build | The owner's decision, 10/12/2026 |
| The printouts were slate | The printouts follow the CIRERMS house style in teal (brand `#18756d`, dark teal `#0f333d`, accent `#5fd0c6`, ink `#0b1824`); the app stays slate | The owner's decision, 10/12/2026 |
| The demo could still be changed by a design package | The demo, the printout designs and `tokens.css` are frozen: nobody changes them unless the owner asks | The owner's decision, 10/12/2026 |
| A rule could be bent if the report mentioned it somewhere | A rule is changed or bent only openly: a `Rule change:` commit line and a "Rule changes" section in the report; no silent deviation | The owner's decision, 10/12/2026 |
| Lists page at 25 (the S0 skeleton's code and the demo draw 25) | Every paged list shows **10** rows a page by default, on the server and in the browser; exports are not paged, and a task board's columns are the one stated exception (a board is seen whole). The skeleton's code and the demo still use 25 until the next package that touches them changes the code (the demo stays as drawn: it is frozen) | The owner's decision, 10/12/2026 |
| A project was drawn with its initials or icon only | A project's uploaded logo is its avatar everywhere, with the current avatar as the fallback (WP3 builds it) | The owner's decision, 10/12/2026 |
| The avatar showed initials only | The avatar shows the person's uploaded photo when they have one and their initials when not, everywhere (WP1 builds it) | The owner's decision, 10/12/2026 |

## Folder layout

```
office-internal-system/
├─ .github/workflows/           # ci.yml (rule checks and walkthroughs on every push); no deploy workflow
├─ src/
│  ├─ server.js                 # boot + listen
│  ├─ app.js                    # express: helmet, CSP, the CSRF header check, /api, static public/, SPA fallback
│  ├─ pwa.js                    # lists the static files the service worker may cache (X1)
│  ├─ config/index.js           # reads .env → one frozen config object
│  ├─ db/
│  │  ├─ index.js               # pool, query(), transaction(), close()
│  │  ├─ migrator.js            # migration and seed engine (from CIRERMS)
│  │  ├─ migrations/            # 20261210_WW####_name.sql
│  │  └─ seeds/                 # NNN_name.sql for every environment; demo/NNN_name.sql for development and tests only
│  ├─ middleware/               # auth.js (session), access.js (privileges), error.js, rate-limit.js
│  ├─ shared/                   # audit.js, password.js, totp.js, errors.js, dates.js, excel.js, exports.js, mail/, settings/,
│  │                            # crypto/ (key-provider.js, aes-gcm.js: the only code that touches the master key),
│  │                            # jobs/ (the daily jobs), printouts/ (renderPdf: Chromium and Handlebars),
│  │                            # backup/ (the nightly backup and its restore, with a small tar writer: WP2)
│  ├─ templates/printouts/      # the printout templates (.hbs), partials, printout.css, helpers.js, fonts: D3's approved design
│  └─ modules/
│     ├─ index.js               # module registration: mounts every <module>/<module>.module.js
│     ├─ auth/  access/  audit/  users/  settings/  tables/  lookups/  dashboard/     # from CIRERMS, adapted
│     ├─ profile/               # a person's own photo and the route that serves photos to signed-in users (WP1)
│     ├─ projects/              # clients, projects, members, links, repos, stack, works done (WP3)
│     ├─ hosting/               # servers, environments, deployments, domains (WP4)
│     ├─ search/  imports/      # Ctrl K search, Excel imports (WP5)
│     ├─ vault/                 # secrets, templates, access rules, grants, reveal, offboarding (WP6)
│     ├─ tasks/                 # board, list, comments, notifications (WP8)
│     ├─ sprints/               # sprints, the backlog, daily snapshots, the sprint report (WP9)
│     ├─ time/                  # time entries, the timer, My Time, Team Time, timesheets (WP10)
│     ├─ billing/               # rates, invoices, payments, the billing report (WP11)
│     └─ guide/                 # the user guide in the app and its PDF book (G1)
├─ public/
│  ├─ index.html                # sign in, the 2FA step, Forgot Password
│  ├─ app.html                  # shell slots: rail, top bar, module tabs, phone header, <main>, bottom bar
│  ├─ offline.html              # shown when there is no network (X1)
│  ├─ sw.js, manifest.webmanifest   # the installable app (X1)
│  ├─ js/core/                  # api, router, nav (the navigation catalogue), access (can), dates, dom, lookups, icons,
│  │                            # choices (the owner's component: never edit), theme-boot, theme, search, pwa, offline
│  ├─ js/shell/                 # rail, module-tabs, phone, search-palette, session, lock, password, two-factor, guide-panel
│  ├─ js/ui/                    # the component kit (docs/design/components.md), pdf-preview.js included
│  ├─ js/sections/              # one file per screen
│  ├─ (/vendor/pdfjs)           # PDF.js from our own origin (no CDN): served by src/app.js from the pdfjs-dist package
│  │                            # at that address, as CIRERMS, not copied into public/ (P1)
│  ├─ css/                      # tailwind input.css (the colour tokens) + compiled output.css
│  └─ assets/                   # logo, icons.svg (built by scripts/build-icons.js), the app's icons (scripts/build-pwa-icons.js)
├─ scripts/
│  ├─ build-icons.js, build-pwa-icons.js
│  ├─ checks/                   # the CI rule checks: colours, choices.js, commit messages, forbidden files, secrets
│  ├─ cron/daily.js             # the daily cron entry: runs every registered job once a day
│  ├─ cron/backup.js            # the nightly encrypted backup: the database, photos and logos (WP2)
│  ├─ backup/restore.js         # checks a backup, or restores it into an empty database (npm run backup:restore)
│  ├─ check-host.js             # S0's host check: database, session, mail, encrypt and decrypt, one PDF, Node version
│  ├─ admin-create.js           # makes the first administrator in production (no demo seeds there)
│  ├─ vault/                    # keygen.js, rotate-key.js, seed-demo.js (development only), restore-drill.js
│  ├─ guide/                    # shoot.js (the guide's pictures), check.js (the chapters against the screens)
│  └─ docs-book/                # builds the technical handbook (Word and PDF)
├─ docs/
│  ├─ PLAN.md                   # the plan (Revision 2) and the status of every package
│  ├─ waves/                    # one brief per wave, for any developer (start with README.md)
│  ├─ reports/                  # report notes: one per package, committed last on its branch
│  ├─ design/                   # demo.html (the approved look and pages), demo-src.html, build-demo.js, components.md,
│  │                            # printouts/ (D3: templates, sample data and sample PDFs, the approved record)
│  ├─ manual/                   # the user guide: one chapter per module, pictures in img/ (G1, G2)
│  ├─ development/              # setup, architecture, modules, database, testing, frontend (K1)
│  ├─ handbook/                 # the technical handbook, Word and PDF (K1)
│  └─ runbooks/                 # hosting.md (what the host allows), deployment.md, database-recovery.md,
│                               # restore-drill.md, key-custody.md, vps-migration.md, incident-troubleshooting.md
├─ storage/                     # mail/ (development e-mail), backups/ (the encrypted backups), imports/ (deleted after use), photos/ (profile photos, WP1), logos/ (project logos, WP3): gitignored
├─ tests/e2e/                   # Playwright walkthroughs, one per module
├─ migrate.js                   # migration CLI
├─ tailwind.config.js
├─ CLAUDE.md                    # the brief for AI coding sessions
├─ CONVENTIONS.md
├─ README.md
├─ .env.example
├─ Dockerfile, docker-compose.yml   # local development only
└─ package.json
```

A new module is a folder under `src/modules/` with a manifest (`<module>.module.js`), its screens in
`public/js/sections/`, and its pages (with `screen`, `action` and `view`) in `public/js/core/nav.js`; nothing
else moves (see *Access, audit and modules*).

## Backend layering

Every module has three files, each with one job, exactly as CIRERMS:

| File | Does | Never does |
|---|---|---|
| `<module>.routes.js` | Read the request, call the service, send the response | SQL, business rules |
| `<module>.service.js` | Business rules (duplicates, membership, dates, the vault's access rules) | Touch `req`/`res`, write SQL |
| `<module>.repo.js` | All SQL for the module, parameterised | Business decisions |

- Always `?` placeholders, never string-built SQL (identifiers such as sort columns come only from allowlists).
- Any save touching more than one table, or a multi-row import, uses `transaction()`.
- Services throw errors from `shared/errors.js`; `middleware/error.js` turns them into responses. An error never
  carries a secret, a password or a code, not even in its message.
- A module's printouts are made in `<module>.printouts.js`, from the same service data as its screens.

### Express 5

This project runs Express 5 (`"express": "^5.3.0"`; it needs Node 18 or later, so Node 20 stands). CIRERMS is on
Express 4, so everything copied from it is ported on the way in:

- **Async handlers go straight in.** Express 5 sends a rejected promise to the error handler itself, so routes are
  written `router.get('/', requirePrivilege(...), async (req, res) => { ... })`. CIRERMS's `asyncHandler` is not
  copied into `shared/errors.js`, and copied routes drop the wrapper.
- **Route paths use the new syntax** (`path-to-regexp` 8): no bare `*`, `?`, `+` or regular-expression characters in
  a path string. A wildcard is named: `'/*splat'`, or `'/{*splat}'` to match the root too (the SPA fallback); an
  optional part goes in braces: `'/:file{.:ext}'`.
- **`req.body` is `undefined`** when no body parser ran (a `GET`, or a request with no matching content type): read it
  as `req.body || {}`, as CIRERMS's routes already do.
- **`req.query` is read-only** and parsed the simple way: no nested `a[b]=1` objects, and a repeated key gives an
  array. Never assign to `req.query`; check each value's type before use and keep cleaned values in a local.
- **Removed calls are not used**: `req.param()`, `res.sendfile()`, `res.send(status)`, `res.json(body, status)`,
  `res.redirect('back')`, `app.del()`. Use `req.params` / `req.body` / `req.query`, `res.sendFile()`,
  `res.status(n).json(...)` and `res.redirect(req.get('Referrer') || '/')`. `res.status()` takes only a whole number
  from 100 to 999.
- **`app.listen`'s callback receives a listen error** (a port in use) instead of the process throwing: `src/server.js`
  checks it.
- `helmet` (8.x) and `express-rate-limit` (8.x) work with Express 5 unchanged.

## API

- Routes: `/api/<module>/<resource>`, for example `GET /api/projects`, `POST /api/projects/:id/members`.
- Success: `{ "data": ..., "meta": { "page", "pageSize", "total", "totalPages" } }` (`meta` only on lists).
- Error: `{ "error": { "code": "DUPLICATE_TASK_PREFIX", "message": "...", "fields": { ... } } }`.
- **Lists are paged, 10 rows a page by default** (owner, 10/12/2026), filtered and sorted on the server. A client may ask
  for another `pageSize` only where a screen needs it, never above 100; the default is one shared constant, never
  repeated as a literal. **Exports are not paged**: they hold the whole filtered list (below).
- **A person in any response** is `{ id, fullName, photoUrl }` (`photoUrl` is `null` without a photo): assignees, authors,
  leads, members, reporters, the person on a time entry or an audit row. The screens hand it to the shared avatar
  component, so the photo shows wherever the person does. **A project in any response** is `{ id, name, logoUrl }` (plus
  its task prefix where shown; `logoUrl` is `null` without a logo), made by one helper (`projectDto`, WP3).
- **CSRF**: the session cookie is `SameSite=Strict`, and every request that changes something must carry the header
  `X-Requested-With: ois` (the api client in `js/core/api.js` adds it); the server refuses one without it (403
  `CSRF`). CIRERMS's `SameSite=None` cookie for embedded previews does not come across.
- **Secrets never travel in a list.** A secret's value is returned only by its reveal route (a `POST`, with
  `Cache-Control: no-store`), never in a URL, a list, an export, a printout or an error.
- Exports (Excel and CSV) and printouts (PDF) are server endpoints that use the same filters as the list. **An export
  is not paged**: it holds every row the filters match, not the 10 on screen. A PDF is
  sent with `Content-Type: application/pdf`, `Content-Disposition: inline` and `X-Content-Type-Options: nosniff`.

## Naming

| Thing | Style | Example |
|---|---|---|
| Files and folders | kebab-case | `project-record.js`, `filter-bar.js` |
| JS variables and functions | camelCase | `findByPrefix` |
| DB tables and columns | snake_case | `project_members.project_id` |
| Lookup tables | `ref_` prefix | `ref_project_status`, `ref_environment_type` |
| Screen ID | `module.screen` | `projects.list`, `vault.secrets` |
| Printout template | kebab-case | `project-sheet.hbs`, `renewals-report.hbs` |

The **screen ID** is the single name for a screen: its page in `js/core/nav.js`, the menu item and the privilege
key (with an action: `view`, `add`, `edit`, `delete`, `approve`).

## Database

- **Every table** has `id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `created_at`, `updated_at`, `created_by` and
  `updated_by`. `utf8mb4` throughout.
- **Declare a foreign key for every link.** The Static Tables in-use check reads them, and so does the reader of
  this schema.
- **Lookup tables (`ref_*`)** carry `code`, `name`, `color`, `sort_order`, `is_active` and `is_system`, plus the
  columns of their own:

  | Table | Its own columns |
  |---|---|
  | `ref_project_status` | `category`: planned, active, on_hold, completed, cancelled, legacy |
  | `ref_task_status` | `category`: todo, in_progress, done |
  | `ref_environment_type` | `is_production` (the vault's access rules read it) |
  | `ref_tech_stack` | `category`: frontend, backend, database, hosting |
  | `ref_project_type`, `ref_engagement_type`, `ref_deployment_status`, `ref_task_type`, `ref_task_priority`, `ref_payment_method`, `ref_repo_provider`, `ref_server_provider`, `ref_registrar` | none |

  `color` holds a token name (`success`, `warning`, `info`, `error`, `brand`, `muted`), never a hex value, picked
  from swatches on the Static Tables page. A `code` is capital letters, digits and `_` (at most 30), unique in its table;
  a name is unique in its table. WP2 built the first nine (migration `20261210_020001`, seed `003_lookups.sql`);
  `ref_payment_method` comes with billing (WP11). `ref_repo_provider`, `ref_server_provider` and `ref_registrar` (block
  `13`, seed `011_providers.sql`) replaced the text a repo, a server and a domain held: the API takes `providerId` and
  `registrarId` and answers with the name too (`provider`, `registrar`).
  **The system rows** (`is_system = 1`, seeded, never set through the API): one project status per category (Legacy
  included), one task status per category, the Live and Staging environment types (Live with `is_production = 1`),
  the Succeeded and Failed deployment statuses and the Normal priority. Code that needs one of them finds it by its
  `code` (or a status by its category), never by its name or id.
  Dropdowns list `is_active = 1` sorted by `sort_order, name`; a record that holds a value since made inactive still
  shows it. A row with `is_system = 1` cannot be deleted and its `code` and category cannot change: the code
  depends on it.
- **Code reads the category, never the name.** Works done is "category completed"; renaming a status or adding "In
  QA" breaks nothing. Status categories, secret types, the project roles (lead, member), and the sprint (planned,
  active, closed) and invoice (draft, issued, void) statuses are code enums.
- **Never hard-delete** a lookup row in use (409 `IN_USE`, as CIRERMS), an account (deactivate it) or a secret's
  record (wipe its value). Projects and tasks are soft-deleted (`deleted_at`).
- **Derived values are read, not stored**: an environment's last deployment is its latest `deployments` row; who is
  on a project is `project_members`; an invoice's paid, part-paid or overdue state comes from its payments and due
  date. The stored exceptions: `projects.completed_at`, set by the service when the status enters the completed
  category and cleared when it leaves it (the audit trail keeps the first); a sprint's daily snapshots; and an issued
  invoice's lines and totals, frozen at issue.
- **Task keys**: `projects.task_prefix` (2 to 6 capital letters, unique) and `projects.task_counter`; a new task
  takes the next number inside its transaction (`SELECT ... FOR UPDATE` on the project row), giving `ACME-42`.
- **Secrets** are stored as one encrypted payload: `key_version`, `iv` (12 bytes), `auth_tag` (16 bytes) and
  `ciphertext`, all `NULL` once wiped (`wiped_at` set). The payload is the template's fields and the notes, as
  JSON; only the label, type and scope are plain.
- Real `DATE` and `DATETIME` columns, `NULL` when missing. Dates go over the wire as ISO `YYYY-MM-DD`; the screens
  and printouts show `dd/mm/yyyy`.

## Migrations

The CIRERMS migrator, unchanged but for the demo JS seeds below (WP1): `-- UP` / `-- DOWN` sections, a `migrations` table with SHA-256 checksums, a
`GET_LOCK` run lock, a stop at the first failing statement.

- Each package numbers its migrations in its own block: `src/db/migrations/20261210_WW####_name.sql`, where `WW` is
  the package number (S0 is `00`, WP3 is `03`). Blocks follow the dependency order. Never edit a merged migration.
- Seeds live in `src/db/seeds/` and insert only missing rows (`INSERT IGNORE` / `WHERE NOT EXISTS`). **Demo data goes
  in `src/db/seeds/demo/`, which the migrator skips when `NODE_ENV=production`.** Demo data that SQL cannot write goes
  in a `src/db/seeds/demo/*.js` file exporting `run(conn)`, which the migrator runs after every SQL seed and never in
  production (WP1, owner approved 10/12/2026: the demo accounts' 2FA secrets are encrypted with the machine's own vault
  key). It inserts or changes only what is missing, like any seed. This system will hold real
  credentials, so no demo account with a known password or 2FA secret may ever exist in production. The first
  production administrator is made with `npm run admin:create`.
- `npm run migrate:fresh` refuses to run when `NODE_ENV=production`, as in CIRERMS.
- Migrations on the host's database run from a developer's machine (`npm run migrate:up` with a `.env` pointing at
  it; owner, 10/12/2026: deploys are by hand), or from the cPanel terminal; `docs/runbooks/deployment.md` says how.

| Command | Does |
|---|---|
| `npm run migrate:make <block> <name>` | Create the next `20261210_<block>####_<name>.sql` with UP and DOWN sections |
| `npm run migrate:up` | Run pending migrations as one batch |
| `npm run migrate:down [steps]` | Roll back the last batch (or N batches) |
| `npm run migrate:status` | Show applied, pending, changed and missing files |
| `npm run migrate:fresh` | Drop all, migrate, seed (refused in production) |
| `npm run seed` | Run seeds (safe to rerun; demo seeds outside production only) |

## Frontend

CIRERMS's frontend rules apply in full (`CONVENTIONS.md` of CIRERMS, *Frontend*). In short:

- `app.html` is the shell; the router runs the route's mount function, which draws the whole screen with the kit in
  `js/ui/` (no HTML templates). Navigation lives in one catalogue, `js/core/nav.js`.
- All requests go through `js/core/api.js` (it adds the CSRF header and handles errors and downloads). A request
  that cannot reach the server shows "cannot reach the server" as the list's error state, never "nothing found".
- **Every add and edit opens in a dialog** (a bottom sheet on a phone), errors under the fields, a confirmation for
  anything that removes, closes or wipes, and a toast after. Toasts never cover a dialog's buttons.
- **Details** read as label and value on one row with a divider (`facts`, `factPanels`), "N/A" when empty.
- **Photos replace avatars everywhere** (owner, 10/12/2026). A person is always drawn by the shared avatar component
  (`js/ui/avatar.js`, built in WP1): their **photo when they have one**, their **initials when not**, the same size and
  the same round shape either way. It covers the side menu's account button and the account menu; Manage Users and the
  user dialogs; task assignees, mentions, comments and activity; project members and leads; sprint boards, Team Time and
  the audit trail; search results; and any other place an avatar appears. No screen draws initials or an `<img>` for a
  person by hand. A photo that fails to load falls back to the initials. See *Profile photos*.
- **A project's logo is the project's avatar everywhere** (owner, 10/12/2026), next to the photo rule. The same shared
  avatar component draws a project (`avatar({ project })`): the **logo when there is one**, the current project avatar
  (initials or icon) when not, same size and shape. It covers the project list and the project's page header, Ctrl K
  search, task cards and the board, sprints and the backlog, time entries and Team Time, invoices and their lines on
  screen, the dashboard, Works Done, environments and deployments, the audit trail, and any other place a project is
  shown. No screen draws a project's initials or `<img>` by hand. See *Project logos*.
- **Wide tables never scroll sideways**: about four key columns, a row opens the full record in a dialog, a "View
  Details" tooltip on desktop, cards on a phone. **10 rows a page**, paged by the server (owner, 10/12/2026); the one exception is a task board's columns, which show every task. A list of short, money-like rows
  (Invoices, Rates and Billing Details) is **table-only**: no `card` renderer, the table at every width, a column
  marked `phone: false` hides below 760 px, and a row still opens the record's dialog (owner, 09/12/2026). Figures that
  open a page are one **summary strip** (one surface, side by side on a desktop, label-and-value rows on a phone), never
  stacked cards. A dialog's details are `facts` rows, never boxed cards; its lists are tables.
- **The side menu folds by itself** (owner, 10/12/2026). From 1000 px it is open (240 px) and the person's own fold is
  remembered in the browser. Below 1000 px it is an icon rail (66 px, names as tooltips) whatever they chose, and the
  same button opens the full menu **over** the page, never beside it: the rail keeps its icon width in the row, so the
  page does not move or squeeze. A choice of page, Esc or a click on the page closes it, and that opening is not
  remembered. The phone layout (760 px and below) keeps its drawer and bottom bar. The width is one constant
  (`FOLD_BELOW` in `js/shell/rail.js`, `RAIL_FOLD_BELOW` in the demo's shell); 1000 px because the open menu then leaves
  the page 760 px, the phone layout's own limit. `docs/design/demo/02-shell.js` is the standard.
- **Text never stretches vertically** (owner, 09/12/2026). A word is never broken across lines and no column is so narrow
  that its text runs down the screen. The main column keeps at least about 10 characters at every width, a phone hides
  secondary columns and folds their detail under the main cell, and `break-words`, `break-all` and
  `overflow-wrap:anywhere` are not used to squeeze a column in. Money, pills and buttons are never cut off.
  `npm run layout:check` runs the rules over the demo and every walkthrough runs them over the real screens
  (`scripts/checks/layout-rules.js`, `t.layoutIssues(page)`).
- **A page's picker** sits on the page without a card, label above, `desk:w-96`, full width on a phone.
- **Colours are tokens** in `docs/design/tokens.css` (the approved slate look; `public/css/input.css` imports it and
  defines no colour, and the Dockerfile's build stage copies it), named by role in `tailwind.config.js`; no hex, no
  `rgb()`, no Tailwind palette colour, no `bg-white` or `text-white` in the app. The only hex allowed outside
  `tokens.css` is the manifest's two colours and the two copies of the mark (`public/assets/logo.svg`, the printouts'
  logo), which mirror the design's. Light and dark mode, following the device until the person chooses. The token
  names are CIRERMS's. `npm run design:check` keeps the import, the tokens and the mark honest.
- **The demo is the standard** (owner, 09/12/2026). A screen matches `docs/design/demo.html`; where the code and the
  demo differ, the code is wrong. Only a design package changes `docs/design/`, and only after the owner approves
  the change there.
- **Type scales with the screen** (CIRERMS's fluid type scale); two layouts, `phone:` (760 px and below) and `desk:`
  (761 px and up).
- **Icons** are Lucide from the sprite (`npm run icons:build` after adding a name).
- **Selects** become searchable dropdowns through `js/core/choices.js`. Never edit that file.
- **Dates** are typed and shown `dd/mm/yyyy`. A form's date is `dateInput()`, a date and time `dateTimeInput()` (`js/ui/field.js`):
  a text field, with a calendar button that opens the browser's own picker. Never a bare `<input type="date">`: it shows
  the date in the browser's language, not ours.
- **No inline scripts or `on*=` handlers**; the Content Security Policy forbids them. Data reaches the page through
  `textContent` and the kit's `el()`, never `innerHTML`: one unescaped field could steal a revealed secret.
- **Secrets on screen**: masked by default; Reveal shows the value in the secret's dialog with a Copy button, and
  closing the dialog forgets it. Never in a list, a URL, `localStorage`, `sessionStorage`, a toast or a printout.
- **Printouts open in the app's preview dialog** (`openPdfPreview` in `js/ui/pdf-preview.js`), never a new tab: the
  browser's own viewer with its toolbar hidden where it can show a PDF inline, the pages drawn by PDF.js on phones.
  Only the app's own Close, Download PDF and Print buttons.
- **The installable app** (X1): `public/sw.js` caches only the app's own static files (listed by `src/pwa.js`) and
  **never `/api/`, a PDF, an export or anything from the vault**; pages go network first, with `offline.html` when
  there is no network; a new deployment shows an update banner with Reload, and the app never reloads itself. What was
  built is in *The installable app (X1)*.
- **The user guide** (G1) opens with Ctrl+H beside any page, and at `#guide`.
- No other CSS framework and no external CDN.

## Access, audit and modules

As CIRERMS: **a module registers itself** with its manifest, and nothing else is edited to add a module.

```js
module.exports = {
  key: 'projects',
  label: 'Projects',
  basePath: '/api/projects',
  routes: './projects.routes',
  privileges: [
    { screen: 'projects.list', label: 'Projects', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'projects.works-done', label: 'Works Done', actions: ['view'] },
  ],
};
```

- **Privileges** are one action on one screen id. Roles with `full_access` (Administrator) get every privilege. A
  module's seed grants its privileges to the Developer role.
- **Every route is guarded** with `requirePrivilege(screen, action)` after `requireAuth`; the server refuses to start
  with an unguarded route. A printout or export route needs the `view` privilege of the screen it prints.
- **Privileges open screens; the services decide records.** A Developer may view every project and task, but edits
  only their own work and the projects they belong to; only an Administrator or the project's lead manages its
  members, links and grants. These rules live in the module's service, never only in the screen.
- **No one reaches above their own role**: only a full-access role makes an administrator or changes, resets or deactivates
  one's account (403 `ADMINISTRATORS_ONLY`, `users.service.js`), and no one gives a role a privilege their own role does not
  hold (403 `BEYOND_OWN_ROLE`, `access.service.js`).
- **Every write is audited, inside its transaction**: `audit.record(tx, actor, { action, table, recordId, before,
  after })`. The trail is append-only: the audit module has no update or delete, and nothing else writes to the
  table. (Shared hosting gives the database user full rights, so this is enforced in code; a database-level
  restriction follows the move to a VPS.)
- **The trail never holds a secret.** `audit.record` drops every field named like a password, code, token or
  secret, and the vault's payload columns (`ciphertext`, `iv`, `auth_tag`, `totp_secret`, recovery code and reset
  code hashes), and a profile photo's file name. Vault events are their own actions: `REVEAL`, `GRANT`, `REVOKE`,
  `WIPE`, `ROTATE`; WP1 added `SIGN IN FAILED`, `LOCKOUT`, `PHOTO_SET` and `PHOTO_REMOVE`; WP3 `LOGO_SET` and `LOGO_REMOVE`. Sign-in,
  sign-out, failed sign-ins, lockouts, password resets, 2FA resets and role changes are recorded by the auth and
  users services.
- **The screens hide what a person may not do**: `can(screen, action)` decides every button, tab and menu item.
- **Static Tables**: one engine for every `ref_` table, driven by `tables.config.js` (from CIRERMS). Screen
  `tables.<slug>`; a row in use is refused with 409 `IN_USE` and made inactive instead; a system row's delete, and a
  change to its code or category, or to an environment type's Production flag, are refused with 409 `SYSTEM_ROW` (its name, colour, order and status may change);
  every table has Print List (P1). Only administrators hold the `tables.*` privileges: the Developer role is granted
  none, and every screen's dropdowns read the lists through `/api/lookups` (`lookups.repo.js` names each table, with
  its category or `is_production`), which needs no grant. 10 rows a page.
- **Settings** (`src/shared/settings`): values the business may change, named `<module>.<rule>`
  (`auth.lockout_attempts`, `vault.reauth_minutes`, `vault.reveals_per_hour`, `vault.rotation_days`,
  `hosting.reminder_days`, `hosting.reminder_days_final`, `system.time_zone`, `time.edit_days`, `billing.currency`, `billing.tax_rate`,
  `billing.payment_days`, `billing.invoice_prefix`, `billing.default_rate`, `billing.company_details`,
  `billing.payment_details`), added by a package's seed with `INSERT IGNORE` and shown on the Settings page.
  `settings.groups.js` lists each group's settings with a unit and limits; most are whole numbers, and a time zone
  (unit `zone`, an IANA name such as `Africa/Lagos`, checked against the zones Node knows) is text, chosen (as the
  currency is) from the `options` the API sends with it, and so are WP11's
  kinds (`TEXT_KINDS`: `currency`, `percent`, `prefix`, `money`, which may be empty, and `lines`). WP2
  added the **System** group (`system.time_zone`, placeholder `Africa/Lagos`) and `vault.drill_days` (90, D5) to the
  **Vault** group, where WP6 added `vault.reauth_minutes` (15), `vault.reveals_per_hour` (30, unit `reveals`) and
  `vault.rotation_days` (180).

### Sign-in and 2FA

- Sign in is username and password, then a 2FA code (or a recovery code). A new account changes its one-time
  password and enrols in 2FA before anything else (the shell shows those steps first).
- TOTP secrets are encrypted with the key provider (below) like any secret. Ten recovery codes are shown once and
  kept as hashes; each works once.
- Failed sign-ins are throttled and lock the account for a while (`auth.lockout_attempts`,
  `auth.lockout_minutes`). An administrator can reset a person's 2FA: audited, it ends their sessions, and they enrol
  again at their next sign-in. The Users page warns when fewer than two active administrators have 2FA.
- **Forgot Password** (CIRERMS's `auth.reset.js`): a 6-digit code e-mailed to the account's address, kept only as an
  HMAC, valid 10 minutes and once, 5 wrong tries, 3 codes an account an hour; the same answer whatever the username;
  a success ends every session. **It resets the password only**: the 2FA code is still needed to sign in, and a lost
  2FA device is reset only by an administrator. No code is ever logged or audited.
- Passwords go through `src/shared/password.js` only (bcryptjs; at least 8 characters with a letter and a digit).
- The session lock (CIRERMS) locks after `SESSION_IDLE_MINUTES` without use.
- **Re-authentication**: `POST /api/auth/confirm` (password or 2FA code) stamps the session; the vault's reveal
  needs a stamp younger than `vault.reauth_minutes` (15).

**As built (WP1):**

- **Two steps, one session.** `POST /api/auth/login` checks the password. With 2FA on, it answers `{ step: '2fa' }` and
  sets only a sign-in ticket: a 5-minute HttpOnly `ois_signin` cookie, sent only to `/api/auth`, that opens nothing.
  `POST /api/auth/login/verify` (`{ code }` or `{ recoveryCode }`) makes the session row. An account with no 2FA yet (a
  new one, or after Reset 2FA) gets a session after the password that opens only its setup steps:
  `requireAuth.allowSetup` lets through Change Password, `POST /api/auth/enrol/start` (the key and its QR picture) and
  `POST /api/auth/enrol` (the first code turns 2FA on and returns the ten recovery codes once); every other route answers
  403 `PASSWORD_CHANGE_REQUIRED` or `TWO_FACTOR_SETUP_REQUIRED`. The sign-in page (`js/sections/auth.js`) draws every
  step as the demo does and resumes the right one on a reload; it takes over the form in `index.html` at once and keeps what
  was typed, and until then the button is disabled and the fields have no names, so a password never reaches the address; the app shell sends an unfinished session back to it.
- **Codes**: `otplib` 13, SHA-1, 6 digits, 30 seconds, one step either side; the last step used is kept
  (`users.totp_last_step`) and a code is never accepted twice. The secret is 20 random bytes in Base32, encrypted with
  `aes-gcm.js` in `users.totp_*`. Recovery codes are `XXXX-XXXX` from a 32-character set, kept as bcrypt hashes in
  `user_recovery_codes`, each used once inside the transaction that checks it.
- **The lockout**: a wrong password, a wrong code or a wrong recovery code counts against the account
  (`users.failed_attempts`); at `auth.lockout_attempts` in a row it locks for `auth.lockout_minutes`
  (`users.locked_until`). A locked account's password is not checked at all; the answer is 423 `ACCOUNT_LOCKED` with
  the seconds left, and the sign-in page shows the time on the person's clock. A right password does not clear the count
  until the code is right too. Manage Users shows Locked and offers Unlock (`POST /api/users/:id/unlock`, `admin.users`
  edit). On top: CIRERMS's throttle of failures per address (in memory; the public sign-in routes also count the address's
  `SIGN IN FAILED` rows since its last sign-in, so a restart does not start it again), and `express-rate-limit` (300 requests a 15 minutes per
  address) on the public sign-in routes.
- **Audit actions** added: `SIGN IN FAILED` (why, never what was typed), `LOCKOUT`, `PHOTO_SET`, `PHOTO_REMOVE`. A sign-in
  records how it passed the 2FA step (`Two-step check`), and a recovery code how many are left.
- **Re-authentication for WP6**: on the server, `requireConfirmed(minutes)` from `src/middleware/auth.js` after
  `requireAuth` (`minutes` a number or an async function of `req`, e.g. reading `vault.reauth_minutes`); without a fresh
  stamp it answers 403 `REAUTH_REQUIRED`. In the browser, `confirmIdentity({ reason, confirmLabel, note })` from
  `js/shell/confirm-identity.js` is the demo's "Confirm It Is You" dialog (`docs/design/demo/50-vault.js`): it asks for
  the password or a code and resolves true once stamped; on `REAUTH_REQUIRED`, call it and try again.

### Profile photos

Built in WP1 (accounts), which owns users (owner, 10/12/2026). A photo is personal data and is kept as carefully as
an account.

- **Who**: a person uploads, replaces and removes their own photo (signed in is enough); an administrator does the same
  for any user (`admin.users`, `edit`). Without a photo the initials stay.
- **What is accepted**: JPEG, PNG or WebP (read from the file's own bytes, never its name or its stated type), **at most
  2 MB**. Anything else is refused with a clear error; a file that will not decode is refused.
- **What is kept** (owner, 10/12/2026): the server (`jimp`, no native module) crops it to the centre square, resizes it to
  **256 px** and writes a new **JPEG**, so the **EXIF and every other metadata are stripped** and the original is never
  stored. Pixel dimensions are capped before decoding.
- **Where**: outside the web root, in `storage/photos/` (gitignored, never under `public/`; **included in the backups and
  restored with the database**), as a random file name; the
  `users` row holds the file name and a version stamp. **Served only to signed-in users**, by an API route, never as a
  static file (`GET /api/profile/photo/:userId`, `Cache-Control: private`, `X-Content-Type-Options: nosniff`, the
  version in the URL so a new photo shows at once). The installable app's service worker never caches it (it caches
  only static files, never `/api/`).
- **Audited**: setting, replacing and removing a photo are `audit.record` rows (who, whose, the action; never the image).
- **The shared avatar component** (`js/ui/avatar.js`) takes a person (`{ fullName, photoUrl }`) and draws the photo, or the
  initials without one or when the image fails to load. Every later package uses it (`docs/design/components.md`).
- **The route is a Rule change**: the `profile` module is `public: true` and guards its own routes with `requireAuth` (as
  `auth` does), because reading a photo needs no screen privilege; WP1 states it with a `Rule change:` commit line and in
  its report (owner approved, 10/12/2026). The other choices are in `docs/waves/wave-1-foundation.md`.

**As built (WP1):**

- **One image helper**, `src/shared/image.js`: `processSquare(buffer, { size, format, flatten, codePrefix, noun })` checks
  the size, the type from the bytes and the pixel size from the header before decoding (at most 10,000 pixels a side and
  25 million in all), turns the picture upright by its EXIF orientation, crops the centre square, resizes it and writes a
  new image with no EXIF or ICC profile. A photo is a 256 px JPEG (quality 85), transparency flattened onto grey. **WP3**
  calls it with `{ format: 'png', flatten: false, codePrefix: 'LOGO', noun: 'logo' }` to keep a logo's transparency; its
  errors are then `LOGO_TOO_LARGE`, `LOGO_TYPE` and `LOGO_UNREADABLE`. The WebP codec is an ES module, imported on first
  use.
- **Uploads** are the picture's own bytes as the body (`application/octet-stream`, at most 2 MB, `express.raw` in
  `src/modules/profile/profile.upload.js`); the browser sends them with `api.putBytes(url, file)`. No multipart parser.
- **The routes**: `GET /api/profile/photo/:userId`, `PUT` and `DELETE /api/profile/photo` (your own), `PUT` and `DELETE
  /api/users/:id/photo` (`admin.users` edit). The version in the URL is `photo_updated_at` to the millisecond.
- **A person in a response**: `personDto(row)` from `src/shared/person.js` (`{ id, fullName, photoUrl }`; `prefix` reads
  aliased columns, `PERSON_COLUMNS` lists what to select). `/api/auth/me`, Manage Users and the audit trail's
  `performedBy` use it.
- **On a screen**: `avatar({ person, size })`. List cards take a person through `card.avatar(row)`. The account menu's My
  Photo row (after Lock Screen, so the demo's rows keep their order) draws the person's avatar in place of an icon (`lead`
  on a menu item); Manage Users' Add and Edit dialogs have a Photo row (`photoPicker` in `js/shell/photo.js`); nothing is
  sent until the dialog saves.

### Project logos

Built in WP3 (projects), which owns projects (owner, 10/12/2026). The same care as a photo.

- **Where it is set**: an optional logo on New Project and Edit Project (a dialog, a sheet on a phone); replace and remove
  too. **Only an administrator or the project's lead** may change it, not ordinary members (the service decides).
- **What is accepted**: JPEG, PNG or WebP, **at most 2 MB**, type read from the bytes. **SVG is refused.** Cropped to a
  square, resized to **256 px** and written as a new **PNG or WebP that keeps transparency** (never flattened onto a
  background; user photos stay JPEG); metadata is stripped and the original is never kept.
- **Where**: `storage/logos/` outside the web root (**included in the backups and restored with the database**), random
  file name; `projects` holds `logo_file` and `logo_updated_at`. **Served only to signed-in users** by
  `GET /api/projects/:id/logo` (the `projects.list` view privilege), `Cache-Control: private`, `nosniff`, the version in
  the URL; never cached by the service worker.
- **Audited**: `LOGO_SET` and `LOGO_REMOVE` (never the image); the project's Activity tab says "changed the logo".
- **Printouts**: **no logo for now** (the printout designs are frozen); it may be added later only as a stated change the
  owner asks for.

**As built (WP3):**

- **The routes**: `GET /api/projects/:id/logo` (`projects.list` view; `Cache-Control: private`, `nosniff`, 404 `NO_LOGO`
  without one), `PUT` (the picture's raw bytes, at most 2 MB, as a photo's) and `DELETE` the same path (`projects.list`
  edit, then the service: an administrator or one of the project's leads, else 403 `LOGO_FORBIDDEN`). The service is
  `src/modules/projects/projects.logo.js`: `processSquare(buffer, { format: 'png', flatten: false, codePrefix: 'LOGO',
  noun: 'logo' })`, a random `<32 hex>.png` in `storage/logos/`, and profile photos' write-then-commit-then-delete
  sequence. PNG is the stored format (WebP stays an option once its encoder is proven on the host).
- **A project in a response**: `projectDto(row)` from `src/shared/project.js` (`{ id, name, taskPrefix, logoUrl }`;
  `prefix` reads aliased columns, `PROJECT_COLUMNS` lists what to select). The version in the URL is `logo_updated_at` to
  the millisecond. The audit trail never keeps `logo_file` (`SKIP` in `src/shared/audit.js`).
- **On a screen**: `avatar({ project, size })` from `js/ui/avatar.js`: the logo whole (`object-contain`) on its own round
  neutral surface, so a transparent logo stays transparent; without one (or when it fails to load) the project's own
  avatar, its task prefix (up to three letters) or the initials of its name, on the same circle. In a list card,
  `card.avatarNode: (row) => avatar({ project: row, size: 'md' })`.

## Projects (WP3)

- **Tables** (block `03`): `clients`, `client_contacts`, `projects` (soft delete: `deleted_at`, `deleted_by`),
  `project_members` (role `lead` or `member`; one row a person and project; several leads allowed), `project_links`
  (`replaces`, `extends`, `migrated_from`), `project_repos` (one primary a project, kept by the service) and
  `project_stack`. A Legacy stub may have no client, type, engagement or prefix; every other project needs them.
- **Membership is read in one place**: `projectsService.roleOf(userId, projectId)` in
  `src/modules/projects/projects.service.js` resolves `'lead'`, `'member'` or `null` (a deleted project: `null`). WP4
  (who logs a deployment), WP6 (`vault.access.js`) and WP8 (who edits a task) call it; nothing else reads
  `project_members` for a rule. `canEdit(ctx, role)` (an administrator, a lead or a member) and `canManage(ctx, role)` (an
  administrator or a lead) are exported beside it; `ctx` is `contextOf(req)`: `{ actor, userId, fullAccess }`.
- **The rules** (all in the service): everyone with `projects.list` view sees every project; an administrator, a lead or a
  member edits the project, its repos and its stack; only an administrator or a lead manages members and links, changes
  the logo and takes a project out of the completed category (Reopen); deleting is `projects.list` delete and an
  administrator; a project in the planned, active or on-hold category keeps at least one lead (409 `LAST_LEAD`); the task
  prefix is 2 to 6 capitals, unique (409 `DUPLICATE_TASK_PREFIX`) and fixed once `task_counter > 0` (409
  `PREFIX_LOCKED`); a link never points to its own project.
- **Completion**: entering the completed category sets `completed_at` (now); leaving it clears it; the trail keeps each
  change of `completed_on`, so the first completion is the earliest such row. Reopen (`POST /api/projects/:id/reopen`)
  moves the project to the active category's system status.
- **Legacy stubs**: `POST /api/projects/legacy` (a name and, optionally, a client) takes the legacy category's system
  status. The Projects list and Works Done leave the legacy category out; the list's Status filter asks for it.
- **The Activity tab** (`GET /api/projects/:id/activity`, 10 a page) reads the audit trail by record id: `projects`
  `'<id>'`; `project_members`, `project_repos` and `project_stack` `'<id>/<child>'`; `project_links` `'<from>><to>'`. A
  package that adds a child table to a project (WP4's environments) records its rows the same way (`'<projectId>/<id>'`)
  and adds its table and wording to `projectsRepo.activity` and `describe` in the service.
- **Clients** (`projects.clients`): a unique name; a client with projects (deleted ones included) is never deleted (409
  `CLIENT_HAS_PROJECTS`); the first contact by its order is the main contact.
- **Screens**: `js/sections/projects.js` (the list; New Project lands on the new record's Members tab with the Set Up This
  Project strip, `?new=1`), `project-record.js` (`#projects/:id/:tab`), `clients.js`, `works-done.js`, and
  `projects-common.js` (the project form, the Logo row, New Legacy Stub). The record's tabs are Overview, Members, Repos,
  Stack, Links and Activity; WP4 adds Environments and Deployments (and fills Where It Runs and the strip's steps), WP6
  Secrets, WP8 Tasks.
- **Printouts** (`projects.printouts.js`): `GET /api/projects/:id/print` (`project-sheet`; its environments section is
  empty until WP4) and `GET /api/projects/works-done/print` (`works-done-report`, the page's filters, not paged), each with
  its screen's view privilege.
- **Grants** (`004_projects.sql`): the Developer role has `projects.list` view, add and edit, `projects.clients` view and
  `projects.works-done` view. Clients are changed and projects deleted by administrators.

## Hosting (WP4)

- **Tables** (block `04`): `servers`, `environments` (project, type, URL, server, lifecycle `active` or
  `decommissioned`), `deployments` (**append-only**: the module has an insert and no update or delete, and no route
  changes one), `domains` (an SSL expiry only for a certificate renewed by hand), `domain_environments` and
  `reminders_sent` (one row per item, due date and threshold).
- **Privileges**: `hosting.servers` (view, add, edit, delete), `hosting.domains` (view, add, edit, delete),
  `projects.environments` (view, add, edit: the environments are a tab of the project's record) and `hosting.deployments`
  (add). The Developer role (`005_hosting.sql`) has the three views, `projects.environments` add and edit, and
  `hosting.deployments` add; servers and domains are changed by administrators.
- **The rules** (all in `hosting.service.js`; membership through `projectsService.roleOf`): an environment is added,
  changed and decommissioned by an administrator or one of the project's leads (as the demo's Add Environment); a
  deployment is logged by the project's members, its leads and administrators, on an active environment only, deployed by
  the person signed in, never in the future (10 minutes' grace); the last deployment is the newest `deployments` row, read,
  never stored; a server that any environment names is never deleted (409 `SERVER_IN_USE` while one is active, 409
  `SERVER_HAS_HISTORY` while a decommissioned one's history keeps it); a URL is unique within its project; deleting a
  domain removes its record only (its environment links and reminders go with it; the audit trail keeps what it was),
  never the domain at its registrar (owner, 14/12/2026).
- **The Activity tab** reads `environments` ('<projectId>/<envId>') and `deployments` ('<projectId>/<envId>/<id>') too:
  "added the environment Live (https://...)", "decommissioned the environment ...", "logged a deployment to Live: v1.2.0
  (Succeeded)" (`projects.repo.activity`, `describe` in `projects.service.js`).
- **Renewal reminders**: the daily job `hosting.renewals` (`hosting.jobs.js`) finds every domain, hand-renewed SSL and
  server due within the first threshold, takes the threshold each has reached (the smallest at or above its days left;
  expired items are not reminded), and e-mails each active administrator and each lead of the projects it serves (through
  its active environments), one message per person and threshold. A `reminders_sent` row (audited, actor `SYSTEM`) is
  written only once a message about the item went out, so nothing is sent twice and an item nobody could be told about is
  tried again the next day. The thresholds are two whole-number settings, `hosting.reminder_days` (30) and
  `hosting.reminder_days_final` (7), the first above the second (the settings engine holds whole numbers, so the demo's
  one "30 and 7" row is two).
- **Screens**: `js/sections/servers.js` (`#servers`, `#servers/:id`), `domains.js` (`#domains`; `?open=<id>` opens a
  domain), `project-environments.js` (the project's tab, Where It Runs, Add and Edit Environment, Log Deployment), and
  `hosting-common.js` (the expiry pills: green beyond 30 days, amber within 30, red within 7 or past).
- **Printouts** (`hosting.printouts.js`): `GET /api/hosting/servers/:id/print` (`server-sheet`), `GET
  /api/hosting/renewals/print?within=&kinds=` (`renewals-report`, 90 days by default, expired items always; Servers or
  Domains view) and the project sheet's environments section (`environmentsSection`, called by `projects.printouts.js`).
  Deployment times print in the company's time zone.
- **For WP5 and WP6**: a server's IP or panel URL is `servers.address` and an environment's URL `environments.url`; a
  server's secrets are scoped by `servers.id`, an environment's by `environments.id`, and the vault's production rule reads
  `ref_environment_type.is_production` through `environments.environment_type_id`.

### The vault

The vault is the highest-risk module. These rules come from the plan (sections 2 and 7) and bind every package:

- **One key provider.** `src/shared/crypto/key-provider.js` is the only code that knows where the master key lives:
  `currentVersion()` and `getKey(version)`. Today it reads the key file named by `VAULT_KEY_FILE` (or the
  `VAULT_KEY_<n>` variables); later it can call a secrets manager. Nothing else reads the key.
- **AES-256-GCM** through `src/shared/crypto/aes-gcm.js` (`encrypt`, `decrypt`), each secret stamped with its key
  version. `scripts/vault/rotate-key.js` re-encrypts every secret to a new version.
- **Typed templates in code** (`vault.templates.js`): VPS (IP, port, user, password), cPanel (URL, user, password),
  Database (host, port, name, user, password), Generic (key and value pairs).
- **Scope**: a secret belongs to a project, an environment, a server or the company.
- **Access** is decided in one function, `vault.access.js`, and nowhere else:

  | Who | Reaches |
  |---|---|
  | Administrator | Every secret, company secrets included |
  | Project lead | All of that project's secrets, production included |
  | Project member | That project's dev and staging secrets; production only through a grant |
  | Server secrets | Administrators, and leads of projects with an environment on that server |

  A production secret is one attached to an environment whose type has `is_production = 1`. Grants live in
  `secret_grants` (a secret or an environment, a user, who granted it, an optional expiry) and can be revoked.
- **Reveal** is `POST /api/vault/secrets/:id/reveal`: it needs the access above, a fresh re-authentication, and is
  rate-limited (`vault.reveals_per_hour`); it is audited as `REVEAL` and answered with `Cache-Control: no-store`.
- **Rotation and offboarding**: each secret keeps `last_rotated_at`; the offboarding report lists every secret a
  person revealed, from the audit trail, as a checklist of passwords to change.
- **Deleting a secret wipes its value**; the row stays for the trail.
- **Never in logs**: no secret, password, 2FA code or key in a log line, error, request log or error tracker. Debug
  pages are off in production.
- **No real secret ever leaves the vault**: not in seeds, tests, fixtures, printouts, guide pictures, reports or
  commits. Demo secrets are made by a script with a development key, outside production.

**As built (WP6):**

- **Tables** (block `06`): `secrets` (`scope_type` and the scope's id in the one matching column, `project_id`,
  `environment_id` or `server_id`, each with its foreign key, all NULL for a company secret, kept by a CHECK; `template`;
  `label`; `key_version`, `iv`, `auth_tag`, `ciphertext`; `last_rotated_at`; `wiped_at`, `wiped_by`) and `secret_grants`
  (`secret_id` or `environment_id`, exactly one; `user_id`, `granted_by`, `expires_on` a DATE, the last day included,
  `revoked_at`, `revoked_by`; never deleted). The secret type is the column `template`: a column named like `secret_*` is
  dropped by the audit trail's filter. Payload: `{ fields: {}, pairs: [{ key, value }], notes }`, one JSON object,
  encrypted as one.
- **Privileges**: `vault.secrets` (view, add, edit, delete: delete is Wipe), `vault.company` (view, add, edit, delete) and
  `vault.offboarding` (view). The Developer role (`006_vault.sql`) has `vault.secrets` view, add and edit. A company
  secret needs `vault.company`'s action, every other `vault.secrets`'; the service checks the secret's own screen.
- **One access function**: `src/modules/vault/vault.access.js` (`canSee`, `canReveal`, `isListed`, `canAddAt`,
  `canManageGrants`), built by `makeAccess(deps)` so `tests/unit/vault-access.test.js` proves every row without a
  database. Membership through `projectsService.roleOf`; a server's secrets reach the leads of projects with an
  **active** environment on it; a grant opens nothing to someone who is no longer a member (Remove Member closes it);
  "today" for an expiry is the company's (`system.time_zone`). Every other secret is *listed* to everyone who opens the
  vault ("Not allowed", label and scope only); a company secret only to those with `vault.company` view.
- **Who adds where** (D2): an administrator anywhere; a lead on the project and its environments; a member on the
  project and its non-production environments. A server's and the company's secrets are added by administrators.
- **The routes** (`/api/vault`, `vault.routes.js` lists them): every answer is `Cache-Control: no-store`; only `POST
  /secrets/:id/reveal` carries a value. The reveal runs `requireConfirmed(vault.reauth_minutes)`, then
  the service counts the person's `REVEAL` rows of the last hour in the audit trail, under a lock on their row
  (`vault.reveals_per_hour`; refused reveals do not count; 429 `REVEAL_LIMIT`), so a restart of the app forgets none.
- **Edit**: a field left empty keeps its value; Generic pairs typed replace the pairs (a pair's empty value keeps the
  value it had under the same key); a changed password field or pair value sets `last_rotated_at`. The whole payload is
  re-encrypted with the current key version. Mark Rotated is an `UPDATE` of `last_rotated_at`. Wipe NULLs the four
  payload columns.
- **Audit**: `INSERT`, `UPDATE` (the label, `values: Changed`, `last_rotated_at`), `REVEAL` (label and scope), `WIPE`,
  `GRANT` and `REVOKE` (project, member, what, expiry) and `ROTATE` (by `SYSTEM`, the key version from and to). Never a
  value: the trail's filter drops the payload columns as well.
- **Key rotation**: `node scripts/vault/rotate-key.js --new-key` asks the key provider for a new version
  (`keyProvider.addVersion()`, which writes it into `VAULT_KEY_FILE`; nothing else reads or writes the key), then
  re-encrypts secrets and 2FA secrets in batches, each a transaction; a rerun finishes what is left. The key provider
  reads the file again when it changes, so a running app reads the new version without a restart.
- **The offboarding report** reads the trail's `REVEAL` rows (`table_name = 'secrets'`) for the person: last reveal,
  reveals, rotated since (`last_rotated_at` after the last reveal). Print is `offboarding-checklist`
  (CONFIDENTIAL); Export is Excel (`/api/vault/offboarding/export`, owner 17/12/2026). Labels and scopes only.
- **Screens**: `js/sections/vault.js` (`#vault`, `#vault/company`), `vault-offboarding.js` (`#vault/offboarding?user=`),
  `project-secrets.js` (the project's Secrets tab), `vault-common.js` (the masked row, the scope card, the secret's dialog,
  Add and Edit), and the server's Secrets card in `servers.js`. A revealed value lives only in the open dialog's variables.
- **Demo secrets**: `scripts/vault/seed-demo.js` (exports `DEMO_PLAINTEXTS`, which the walkthrough looks for everywhere a
  value must not be), run by `src/db/seeds/demo/006_vault.js`.

**As built (WP7), the operations around the vault:**

- **Tables** (block `07`): `restore_drills` (`drilled_on`, `done_by` an administrator, `result` passed, partial or
  failed, `notes`; never changed or deleted) and `key_custodians` (`copy_code` A or B, unique; `user_id`; `holds_since`;
  `last_checked_on`). Names, dates and results only: never a key or a secret. No seed: both privileges are for
  administrators, who hold every privilege.
- **Privileges**: `imports.secrets` (add; declared with the other imports in `imports.module.js`, served by the vault at
  `/api/vault/import`) and `vault.operations` (view, add). No Developer grant.
- **Import Passwords** (`src/modules/vault/vault.import.js`, `#vault/import`): the file is the request's raw bytes, an
  `.xlsx` of at most 5 MB, read **in memory** (exceljs from the buffer) and never written to disk, `storage/imports/`
  included; the browser keeps it and sends it again for each step (columns, review, import). The column map travels as
  `map=<column number>:<target>;...`: target codes only, never a header or a value. A row is checked as Add Secret checks
  it (`vault.templates.buildPayload`) and placed where Add Secret may place it (`vault.access.canAddAt`); Scope names a
  server, a project, `Project · Environment` (a slash works too) or Company, any letter case; not found or naming two
  places is a problem row. A label already in that scope, on file or earlier in the file, is a problem row. A password
  field or a Generic value is taken exactly as typed (never trimmed); a Generic column's name is its key (characters
  other than letters, digits, `_ . -` become `_`). The preview answers labels, scopes and problems only; the import is
  one transaction (`expect=N`, 409 `IMPORT_CHANGED` when the count differs), each secret written by
  `vault.service.insertImported` and audited as Add Secret's `INSERT` with `source: Import Passwords`.
- **Restore Drill and Keys** (`vault.operations.js`, `#vault/operations`): the status (last drill, age, due at
  `vault.drill_days` or with none, the next due day), the history 10 a page, Record Drill (a day not in the future, an
  active administrator, a result; `INSERT` audited) and Record a Check (not before the copy was taken, not in the future;
  `UPDATE` audited). Custodians are named and changed on the page (owner, 17/12/2026): **Name Custodian** while a copy
  has no holder, **Change** on a row (`POST /api/vault/custodians`: an active administrator who does not hold the other
  copy, a day not in the future; a new holder's last check starts again; `INSERT` or `UPDATE` audited), and a row
  whose holder is no longer an active administrator (deactivated, or no longer in a full-access role) is flagged for a
  new one. `npm run vault:custodian` does the same from the server (by `SYSTEM`), for a first install.
- **The daily reminder** (`vault.jobs.js`, `vault.drill-reminder`): when a drill is due it e-mails the active
  administrators, on Mondays only (the day the daily job runs for), until one is recorded.
- **The restore drill** (`scripts/vault/restore-drill.js`, `docs/runbooks/restore-drill.md`): `--make-canary` once on the
  live system (a company Generic secret `Restore drill canary <12 hex>`: a random value, not a credential, whose label
  carries the start of its SHA-256); then, on a clean machine, the backup restored into an empty database and folder and
  three checks: every migration present, the canary decrypted with the key (`--key-file`, a custodian's copy) and
  matching its label, every photo and logo the records name present and decoded as an upload is. PASSED, PARTLY (no
  photo or no logo to check) or FAILED. It never prints the canary's value or a key.
- **Runbooks**: `restore-drill.md`, `key-custody.md`, `vps-migration.md` (the new master key and the credentials changed
  after the move; the audit table restricted to `SELECT, INSERT` for the app's database user).

## Search and imports (WP5)

- **No tables** (block `05` unused) and **no seed**: the search reads the other modules' tables, and an import writes
  through their repos.
- **Search** (`src/modules/search/`, `GET /api/search?q=`): 2 characters at least (422), at most 100 kept; MySQL `LIKE`
  with its own characters escaped, ordered exact match, then a match at the start, then by name. At most `SEARCH_LIMIT`
  (5) of each kind, in a fixed order: projects (name, task prefix), clients (name), servers (name, `servers.address`),
  environments (`environments.url`), domains (name) and repos (`project_repos.url`). The route is open to anyone who may
  view one of the searched screens (`requireAnyPrivilege`); the service returns each kind only to a person who may view
  its screen (an environment needs `projects.environments` and `projects.list`), and a server's "runs" list only to one
  who may view projects. A Legacy stub is left out of the project results, as every list leaves it out; a soft-deleted
  project and its environments and repos are never found. **The vault is never searched.** A project travels as
  `projectDto` (on a project, an environment and a repo). The palette (`js/shell/search-palette.js`) asks the server from 2
  characters and shows two groups, as the demo: Screens, then Records; a project's and an environment's row shows the
  project's avatar. A client's result opens `#clients?open=<id>`, a domain's `#domains?open=<id>`.
- **Imports** (`src/modules/imports/`, `#admin/imports`, `js/sections/admin-imports.js`): privileges `imports.clients`,
  `imports.projects` and `imports.servers` (`add`), granted to no Developer. The columns of each template live once, in
  `imports.types.js`. `GET /api/imports` (the types the person may run), `GET /api/imports/:type/template`, `POST
  /api/imports/:type/review`, `POST /api/imports/:type/problems` and `POST /api/imports/:type?expect=N`: a file is the
  request's raw bytes (`api.postBytes`), an `.xlsx` of at most 5 MB (413 `IMPORT_TOO_LARGE`), written to
  `storage/imports/` under a random name, read there and deleted at once, whatever happens. Nothing of it is kept: the
  browser keeps the chosen file and sends it again for the problem rows and the import, and the server checks every row
  again then. The columns are matched by header (any order or case; a column the template lacks is ignored; a missing
  required one refuses the file, 422). Lookups are matched by code or name, any case (the lead by username); one not
  found or not active, a value too long, a bad date (`dd/mm/yyyy`, or a real Excel date), a duplicate on file or in the
  file (the later row) is a problem row, never a guess and never cut. The import writes the ready rows in **one
  transaction** with the owning modules' repos (`projects.repo.js`, `hosting.repo.js`) and the same audit rows as New
  Client (with its contact), New Project (with its lead) and New Server; when the ready count differs from the one the
  person confirmed (`expect`), or a unique key refuses a row, nothing is saved (409 `IMPORT_CHANGED`) and the page reviews
  the file again. The review's problem rows, its ready rows and the imported records are paged 10 at a time in the
  browser, from the review the server returned (see the WP5 report, *Rule changes*).

## Tasks (WP8)

- **Tables** (block `08`): `tasks` (project, number, title, description, type, status, priority, assignee, reporter, due
  date, parent task, `deleted_at` and `deleted_by`; unique project and number) and `task_comments` (task, author, body,
  `edited_at`; a comment is never deleted). Seed `007_tasks.sql`: the Developer role has `tasks.board` and `tasks.list`
  view, add and edit; demo data in `src/db/seeds/demo/007_tasks.sql` (every category, subtasks, a mention, one overdue and
  one due tomorrow, the dates counted from the day the seed runs).
- **Keys**: a new task locks its project's row (`SELECT ... FOR UPDATE`, the row alone: MariaDB has no `FOR UPDATE OF`),
  writes `task_counter + 1` back and inserts the task in the same transaction; a number is never reused, a deleted task
  keeps its row and its number.
- **Two screens over the same tasks**: `tasks.board` (the board) and `tasks.list` (the list and My Tasks). A task is read
  with either screen's view and added or changed with either's add or edit; the list, My Tasks and the task report need
  `tasks.list` view, the board `tasks.board` view. **Delete is guarded by the edit privilege** and decided by the service
  (administrators and the project's leads: a lead holds the Developer role, which has no delete); a comment is guarded by
  view (anyone who sees a task may comment on it).
- **The rules** (all in `tasks.service.js`; membership through `projectsService.roleOf`, `canEdit`): the project's members,
  leads and administrators add and change its tasks (fields, status, subtasks); only a comment's author edits it (403
  `NOT_THE_AUTHOR`); administrators and leads delete (403 `NOT_A_LEAD`), and the task's subtasks go with it; a Legacy stub
  or a project without a prefix takes no task (409 `NO_TASK_PREFIX`); subtasks are one level deep (the parent is a task of
  the same project that is not a subtask, and a task with subtasks never becomes one; 422 on `parentId`). A done task is
  the done category, never a status's name. A missing status is To Do's system row and a missing priority Normal (by code).
- **API** (`/api/tasks`): `GET /meta` (statuses in board order, the projects with their next key, `canAdd` and `open`,
  the active people), `GET /board?projectId=` (one project's tasks, not its subtasks, **not paged**: owner, 10/12/2026),
  `GET /` (10 a page; `mine=1` is My Tasks; `status=open` leaves out the done category; `assigneeId=none` the
  unassigned), `GET /print`, `GET /parent-choices`, `POST /`, `GET|PUT|DELETE /:id`, `POST /:id/move`,
  `GET|POST /:id/comments` (`page=last` opens on the newest), `PUT /:id/comments/:commentId`, `GET /:id/activity`. A task
  carries its project as `projectDto` and its assignee and reporter (and a comment its author) as `personDto`.
- **E-mails** (`tasks.mail.js`, D5's designs): assigned (to the new assignee, unless they assigned themselves) and
  mentioned (`@username`, to active people who may see tasks, never the author; an edit e-mails only those newly
  mentioned) are sent **after the transaction commits**: a failure is logged without the message and the change stands.
  The daily job `tasks.due` (`tasks.jobs.js`) e-mails each person their tasks overdue and due tomorrow, one message a
  person; its `job_runs` row keeps a second run the same day from sending again.
- **The Activity tab** reads the audit trail: `tasks` `'<id>'` and `task_comments` `'<taskId>/<commentId>'`; a task's
  audit rows keep plain names (status, priority, assignee, key), so `describe` in the service says "moved it from To Do
  to In Progress".
- **Search**: `search.repo.js` `tasks` (key or title; never a deleted task), for those with either view; the palette
  opens `#tasks/list?open=<id>`.
- **Screens**: `js/sections/tasks.js` (`#tasks/board?project=`, `#tasks/list?open=`, `#tasks/mine`),
  `tasks-common.js` (the card, the pills, the task's dialog, New Task and Edit, Move, Print) and `project-tasks.js` (a
  project's Tasks tab). **Extending the dialog** (WP9, WP10): `TASK_EXTRAS` in `tasks-common.js` takes more side rows
  (`facts`), tabs (`tabs`: WP10's Time), form fields (`formFields`: WP9's Sprint and Points), card pills (`cardPills`:
  points) and the Work on This Task buttons (`work`: Move to Sprint, Start Timer, Log Time). The board's filters are the
  picker's selects in `mountTaskBoard`; a Sprint filter joins them there.
- **Printouts** (`tasks.printouts.js`): `GET /api/tasks/print` (`task-report`, the list's filters, the tasks not done when
  no status is chosen, grouped by project, landscape); the project sheet's Tasks Open (`tasks.service.openCount`).

## Sprints (WP9)

- **Tables** (block `09`): `sprints` (project, name, goal, start and end dates, status: planned, active or closed, a code
  enum; `committed_tasks` and `committed_points`, written by Start; `closed_at`; a name is used once a project),
  `sprint_snapshots` (one row a sprint and day: open and done tasks and points), `sprint_carryovers` (the tasks not done at
  Complete, where each went: a planned sprint or `NULL` for the backlog, and its title, status and points then) and
  `sprint_done_tasks` (the tasks done at Complete, with their title, assignee and points then). `tasks` gains `sprint_id`
  and `estimate_points`. Seed `008_sprints.sql`: the Developer role has `sprints.backlog` view, add and edit; demo data in
  `src/db/seeds/demo/008_sprints.sql` (Fleet Tracker: a closed sprint with its record, an active one halfway through, a
  planned one and a backlog; the dates counted from the day the seed runs).
- **The rules** (all in `sprints.service.js`; membership through `projectsService.roleOf`): administrators and the
  project's leads create, edit, start, complete and delete its sprints (403 `NOT_A_LEAD`); its members, leads and
  administrators move its tasks (403 `NOT_A_MEMBER`); a sprint holds only its project's tasks and never a subtask (422); a
  closed sprint takes no task (409 `SPRINT_CLOSED`) and is never edited, though a task may leave it; only a planned sprint
  is deleted (409 `SPRINT_NOT_PLANNED`), its tasks going back to the backlog; the end date is on or after the start.
  **One active sprint a project**: Start locks the project's row and reads the active sprint with a locking read
  (`FOR UPDATE`; a plain read sees the transaction's first snapshot under REPEATABLE READ), so two Starts at once never
  both succeed (409 `SPRINT_ACTIVE`). **The backlog** is a project's tasks in no sprint (or left in a closed one), not done,
  not subtasks. "Today" is the company's (`system.time_zone`); days left count to the end date, as the demo.
- **A closed sprint reads its own record**: its numbers and burndown from its snapshots, its done and carried-over tasks
  from `sprint_done_tasks` and `sprint_carryovers`, so a later change to a task never rewrites its dialog or report.
- **The daily job** `sprints.snapshot` (`sprints.jobs.js`) writes each active sprint's snapshot for the day only when the
  day has none (`INSERT IGNORE`), so a second run writes nothing even without its `job_runs` row.
- **API** (`/api/sprints`): `GET /projects`, `GET /choices?projectId=` (the planned and active sprints: the board's filter,
  the task form, Move to Sprint; any of `sprints.backlog`, `tasks.board` or `tasks.list` view), `GET /backlog?projectId=`,
  `GET /closed?projectId=` and `GET /tasks?sprintId=|projectId=&backlog=1` (10 a page), `POST /tasks/:taskId/move`
  (`{ sprintId }`, empty for the backlog), `POST /`, `GET|PUT|DELETE /:id`, `POST /:id/start`, `POST /:id/complete`
  (`{ to }`: a planned sprint's id or `backlog`), `GET /:id/print`. Start and Complete take the edit privilege; Delete the
  delete or edit privilege; the service decides who.
- **A task's sprint and points** go through the task's own routes (`tasks.service`: `sprintId`, `points`; a field left out
  keeps its value; a task made a subtask leaves its sprint), checked by `sprints.service.sprintForTask`. A move is an
  `UPDATE` of `tasks` with the field `sprint` (the Activity tab says "moved it to Sprint 2"); `tasks.repo.taskWhere` takes
  `sprintId` and `backlog`.
- **Screens**: `js/sections/sprints.js` (`#sprints?project=`), `sprints-common.js` (the points pill, the sprint's dialog and
  its burndown, New and Edit Sprint, Start, Complete, Move to Sprint, Print) and `sprints-task-extras.js` (Sprint and
  Points in the task's dialog, form and card, and Move to Sprint, through `TASK_EXTRAS`; imported by every page that opens a
  task). The board's Sprint filter is in `tasks.js`.
- **Printout** (`sprints.printouts.js`): `GET /api/sprints/:id/print`, D4's `sprint-report` (portrait). An active sprint
  prints its tasks now (the unfinished under "Not Done Yet"); a planned one has none (409). Time Logged and each task's
  Time stay empty until time tracking (WP10) fills them.

## Time (WP10)

- **Tables** (block `10`): `time_entries` (person, project, task or none, `work_date`, `minutes` as a whole number,
  note, `billable`, and `invoice_id`, left empty for WP11, which adds its foreign key) and `time_timers` (one row a person,
  unique `user_id`: project, task, note, `started_at` in UTC). Seed `009_time.sql`: the Developer role has `time.mine`
  view, add, edit and delete and `time.team` view; the `time.edit_days` setting (31, the Settings page's **Time** group).
  Demo data in `src/db/seeds/demo/009_time.sql` (two weeks of working days, billable and not, and `dev1`'s running timer,
  counted from the day the seed runs).
- **The rules** (all in `time.service.js`; membership through `projectsService.roleOf`): a person logs time on the
  projects they are a lead or member of, administrators on any (403 `NOT_A_MEMBER`); the task belongs to the entry's
  project and is not deleted (422 on `taskId`); 1 to 1,440 minutes an entry and 1,440 in all for a person's day (422 on
  `minutes`), decided under a lock on the person's `users` row so two saves at once never pass it; no future date (422
  on `date`; "today" is the company's, `system.time_zone`); the author edits and deletes their own entries,
  administrators anyone's (403 `NOT_THE_AUTHOR`); an entry for a day more than `time.edit_days` days ago is added,
  changed or deleted only by an administrator (403 `EDIT_WINDOW`, also for moving an entry back past it); **an entry
  with an `invoice_id` is never changed or deleted, by anyone** (409 `ENTRY_INVOICED`; the repo's `UPDATE` and `DELETE`
  also require `invoice_id IS NULL`). An administrator may move an entry to any project; anyone else to a project the
  entry's person belongs to.
- **The timer**: one a person (409 `TIMER_RUNNING`); Start stores `started_at` from the database's clock
  (`UTC_TIMESTAMP()`), and `GET /api/time/timer` answers it with the server's time now, so the page counts from it
  without trusting the device's clock. **Nothing runs on the server.** Stop deletes the row and answers the day it
  started (the company's), the minutes elapsed **rounded up** to the next whole minute (at least 1), its project, task
  and note: the page opens Log Time with them, and nothing is logged until the person saves. Start and Stop are audited
  (`time_timers`, `INSERT` and `DELETE`).
- **Team Time's scope**: administrators everyone's entries; a lead the entries on the projects they lead; anyone else
  none (an empty list, not a 403: the Developer role holds `time.team` view, and the service decides). The totals by
  person and by project cover every entry the filters match, not just the page; `filter=unbilled` is billable time on
  no invoice, and an administrator's answer also carries its count (D5's note; the note shows to those with
  `billing.invoices` view, so from WP11 on).
- **API** (`/api/time`): `GET /meta`, `GET /tasks?projectId=`, `GET /mine?week=` (the week from Monday holding that
  day), `GET /mine/print?from=&to=`, `GET|POST /timer`, `POST /timer/stop`, `GET /team/meta`, `GET /team` (10 a page,
  with `summary`: the scope and the totals), `GET /team/print`, `GET /task/:taskId` (a task's Time tab, 10 people a
  page), `POST /entries`, `GET|PUT|DELETE /entries/:id`. An entry carries its person as `personDto` and its project as
  `projectDto`, and `canEdit` for the person asking (the server decides again on save).
- **Screens**: `js/sections/time.js` (`#time/mine?week=`, `#time/team?filter=unbilled`), `time-common.js` (Log Time and
  Edit Time with Delete, the read-only entry, Start and Stop, Print) and `time-task-extras.js` (the task's Time tab, and
  Start Timer, Stop Timer and Log Time under Work on This Task, through `TASK_EXTRAS`; imported beside
  `sprints-task-extras.js` by every page that opens a task). The top bar's chip is `js/shell/timer-chip.js` (started by
  the shell; it tells the pages `ois:timer` when the timer starts or stops).
- **Printouts** (`time.printouts.js`): `GET /api/time/mine/print` and `GET /api/time/team/print` (the list's filters, in
  the person's scope), D4's `timesheet` (portrait); a team's timesheet with no one person adds a Person column. The
  sprint report's Time Logged and each done task's Time (`sprints.printouts.js`) are the time on the sprint's tasks from
  its start to its end (or the day it closed, if later), from `time.service.minutesOnTasks`.
- Time shows as `h:mm` everywhere (whole minutes underneath); dates `dd/mm/yyyy`.

## Billing (WP11)

- **Tables** (block `11`): `ref_payment_method` (a Static Table; `TRANSFER` is its system row), `billing_clients` (one row a
  client: bill-to text, one invoice e-mail), `billing_rates` (a client, a project, or a person on a project, never two,
  kept by a CHECK; `hourly_rate`, `valid_from`; its end is the day before the next one of the same scope, never stored),
  `invoices`, `invoice_lines`, `invoice_payments` and `invoice_sequences` (one row a year). `time_entries` gains the foreign
  key on `invoice_id`, and `invoice_line_id`, written by Issue: the frozen line an entry was billed on, so the appendix
  prints the rate it was billed at. Seed `010_billing.sql`: the payment methods and the seven `billing.*` settings, all
  placeholders, and **no grant**; demo data in `src/db/seeds/demo/010_billing.sql`.
- **Money**: the pool answers a `DECIMAL` as a JavaScript number, so `billing.repo.js` never selects an amount as it is: it
  casts it to whole minor units in SQL (`MINOR(...)`) and writes the text `money.toDecimal` gives. `billing.money.js` holds
  every calculation (BigInt products, one rounding, half up), proved by `tests/unit/billing-money.test.js`. **Amounts in an
  answer are whole minor units; in a request they are the typed text** (`'1,250.50'`), read by `money.toMinor`.
- **A draft** stores its client, project, period and fixed lines, and nothing worked out: its time lines and totals are
  computed from its entries, today's rates and settings each time it is read, so a rate added late prices it at once. A time
  line's key (`t<person>-<project>-<rate>`) names it in a request. An entry with no rate is a line with no amount.
- **Issue** locks the invoice first, prices the draft again, refuses it with no line (409 `NO_LINES`), an entry with no rate
  (409 `NO_RATE`, naming up to five) or a total other than the one confirmed (`expectedTotal`, 409 `DRAFT_CHANGED`), writes the
  time lines, takes the number and freezes the currency, VAT, totals, bill-to text and the company's and payment details. The
  year's sequence row is made and locked by an upsert, then read `FOR UPDATE`, so two Issues at once wait, never deadlock.
- **After Issue** every draft action answers 409 `NOT_A_DRAFT`. **Void** needs a reason and no payments (409
  `HAS_PAYMENTS`: remove them first, each with its reason), keeps the number and lines and releases the time. A payment is
  checked against the balance under the invoice's lock. `stateOf` in the service, and `STATES` in the repo for the filters,
  are the only places that decide paid, part paid and overdue; change them together.
- **Adding time**: all of the chosen entries or none; one on another invoice is 409 `ENTRY_INVOICED`. The entries' rows are
  locked, so two drafts never take the same one. Releasing is `repo.release`; nothing else clears `invoice_id`.
- **Audit**: `ISSUE`, `VOID` and `EMAIL` are actions of their own; `invoices` `'<id>'`, `invoice_lines` and
  `invoice_payments` `'<invoiceId>/<id>'`, `billing_clients` `'<clientId>'`, `billing_rates` `'<id>'`. The History table reads
  these rows (`historyPage`), so their field names are part of the screen.
- **API** (`/api/billing`): `billing.routes.js` lists every route. `billing.invoices`: view, add (New Invoice), edit (lines,
  time, payments, e-mail), delete (a draft, a wrong payment), approve (Issue, Void); `billing.rates`: view, edit.
- **E-mail**: `mail.send` takes `attachments`. The request names the address the person confirmed (409 `ADDRESS_CHANGED` when
  the client's is another by then); a failure is 502 `MAIL_FAILED` and changes nothing.
- **The daily job** `billing.overdue` tells the active administrators of the invoices due the day before with a balance; after
  days it did not finish, those days' too (from the last `job_runs` row that did).
- **Printouts** (`billing.printouts.js`): `invoice` (`GET /invoices/:id/print`, the PDF E-mail Invoice attaches) and
  `billing-report` (`GET /invoices/print`, the list's filters, also `from` and `to`). `billing.payment_details` is printed as
  facts, one `Label: value` a line.
- **Screens**: `billing-invoices.js` (the page), `billing-invoice.js` (`openInvoice`, `openNewInvoice`: Team Time uses it
  too), `billing-rates.js` and `billing-common.js` (`pagedTable`: a table in a dialog, 10 rows a page from the server). The kit
  gained `ui/summary-strip.js` and `listView` **with no `card`**: the table at every width, its columns taking `w`, `right`,
  `phone: false` and `narrow: false`.

## Dashboard and exports (WP12)

- **No tables, no seed, no setting** (block `12` and `011_dashboard.sql` unused).
- **The dashboard** (`dashboard.service.js`, `GET /api/dashboard/summary`) holds no SQL: **each figure is counted by the
  module that owns it, with the filters of the list its tile opens** (`projects.service.count`, `hosting.service.renewalsDue`
  and `recentDeployments`, `tasks.service.myCounts`, `sprints.service.mine`, `time.service.mine` and `unbilledTotals`,
  `billing.service.owed`, `vault.service.rotationCount`, `vault.operations.status`, `projects.service.worksDoneCount`). A new
  tile does the same. A figure whose
  screen the person may not view is left out of the answer and never read; `administrators` is for full-access roles only.
- **Its look (D6)**: four main tiles, then one **At a glance** row of small cards in its own sideways scroller, then two lists of
  five. A figure is never coloured: a card with `warn` ('warning' or 'error') comes first and colours its icon and small line, so
  the row is neutral when nothing is late. A new figure is one object in `mainTiles` or `glanceCards` (`js/sections/dashboard.js`).
- **`?filter=` on a list's address** is a tile's filter. The list's API takes the same `filter`, beside its toolbar's own, so
  the export and the printout follow it; the page names it with `filterStrip` (`js/ui/filter-strip.js`). `due30` is due within
  30 days **or expired**. Renewals Due counts dates (a domain and its hand-renewed SSL are two), so its figure is the sum of
  the dates on the Domains and Servers lists, and Deployments counts deployments where its list shows their projects.
- **An export** is `GET <the list's address>/export?format=xlsx|csv` with the list's filters and its view privilege, written in
  `<module>.exports.js` with `exporter` and sent by `sendExport` (`src/shared/exports.js`). It calls the list's own repo query
  with no paging (`paging = null`), never a copy of it, and has no row limit. A column's `kind` in `src/shared/excel.js`
  (`date`, `datetime`, `money`) makes a real date or number in Excel; money is given in whole minor units. Text that begins
  like a formula is made harmless. Only the vault's offboarding checklist leaves the vault (WP6).
- **Billing's exports** need `billing.invoices` view. Team Time's gives an invoice's number only to a person with that
  privilege; a lead's says Yes or No.
- **Screens**: `js/sections/dashboard.js`; `exportButton({ what, columns, url })` (`js/ui/export-dialog.js`) puts Export and
  its dialog on a list, `url()` reading the filters when Download is pressed.

## The installable app (X1)

- **The list and the version** (`src/pwa.js`, `GET /sw.js`, sent `no-cache`): every script, stylesheet, image and icon under
  `public/`, by its type, less the two pages and `input.css`. A new static file joins by itself; a PDF, a spreadsheet or any
  other type never does. The version is the package version and a hash of what the files hold, so a deployment that changes
  nothing under `public/` shows no banner.
- **The worker** (`public/sw.js`) stores the list once, when a version installs (passing over the browser's own cache), and
  never while the app is used. It does not answer for anything outside the list: `/api/`, which every photo, logo, PDF,
  export and secret is under, goes to the network as if there were no worker. **Never serve such a thing outside `/api/`.**
- **Pages** (`*.html`) are sent `no-cache`, so a new version's page is seen at once and an old copy never opens offline.
- **The update banner** (`js/core/pwa.js`): Reload moves its own tab only; another open tab keeps what is typed in it and has
  its own banner. **Never reload the app from code.**
- **Offline** (`js/core/offline.js`): the banner follows the browser's offline state. When the connection is back the page
  draws again if it shows something that could not load, or if Retry was pressed, but never over an open dialog or something
  typed on the page. A failed load is found by the `wifi-off` icon of its empty state (or the router's `data-load-failed`), so
  **a list or card that cannot load shows `emptyState({ icon: 'wifi-off', ... })` with the error's message**, and never looks
  empty or keeps loading.
- **Signing out** sends the worker `SIGN_OUT` (`clearHeld`): every other cache, and any entry that is not a static file, is
  deleted. It holds none; the rule is tested by planting one.
- **Download App** (`accountItems`) shows only while the browser offers to install (`beforeinstallprompt`).
- **The CSP** is `manifest-src 'self'` and `worker-src 'self'` (no `blob:`; PDF.js's worker is our own file).
- **The manifest's two colours** are the light `--sidebar` and `--background`; the walkthrough compares them with `tokens.css`.
  The icons are made from the mark by `npm run icons:pwa` (needs Playwright): run it again if the mark changes.

## Sprints, time and billing

Brought into scope by the owner (03/12/2026): the plan's "a task board is enough" (section 10) no longer holds. D4
designs the pages; WP9, WP10 and WP11 build them.

- **Sprints** (WP9) belong to one project and hold only its tasks; a project has at most one active sprint. Points
  (`tasks.estimate_points`) are optional. A sprint's numbers come from its snapshots (`sprint_snapshots`: one when it
  starts, one a day while it is active, one when it closes) and its carryovers, so later changes to its tasks never
  rewrite a closed sprint's report. Leads and administrators plan, start and complete; members move their project's
  tasks.
- **Time** (WP10) is kept in whole minutes (`time_entries.minutes`), never hours with decimals. A person logs time
  only on the projects they belong to. The timer keeps only its start on the server: nothing runs on the server while
  it shows the time. **An entry on an invoice (`invoice_id` set) never changes.** Leads see their projects' time,
  administrators everyone's.
- **Money** (WP11) is `DECIMAL(14,2)` in the database and whole minor units (integers) in JavaScript: **never a
  float**. One currency, the `billing.currency` setting. Each line's amount is rounded once, half up; the tax is the
  subtotal × the rate, rounded once; the total is their sum. Screens and printouts show money right-aligned with the
  currency code, two decimals and thousands separators.
- **Invoices**: a draft has no number. Issue gives the year's next number (`<prefix>-<year>-<0001>`, from
  `invoice_sequences` under `SELECT ... FOR UPDATE`) and freezes the lines, rates, tax rate, currency and totals.
  **An issued invoice never changes**: a mistake is voided (it keeps its number, which is never reused) and a new
  invoice issued. Paid, part paid and overdue are worked out, never stored.
- **Billing is the Administrator's**: no billing privilege is granted to the Developer role. Rates, bill-to details
  and amounts never appear on a Developer's screen, export or printout.
- **Not part of billing** unless the owner adds it: more than one currency, credit notes, expenses, online payments,
  a client portal, links to accounting software.

## Printouts

CIRERMS's printouts, unchanged in how they work (CIRERMS `CONVENTIONS.md`, *Frontend*, the printout rules):

- **Handlebars templates made into PDFs on the server by Chromium.** The templates, partials, `printout.css`,
  helpers and fonts are in `src/templates/printouts/` (D3's approved design, kept as a record in
  `docs/design/printouts/` with a `<name>.sample.json` per template and the sample PDFs); the renderer is
  `src/shared/printouts/` (`renderPdf(template, data, { landscape })`). No pdfkit, no hand-written PDF HTML, nothing
  fetched from the internet while rendering.
- **To add a printout**: read the template's `.sample.json` (the data shape); write `<module>.printouts.js` turning
  the service's data into that shape and returning `renderPdf('<template>', data)`; pass `generatedBy` (the
  signed-in person's name): the footer prints it with the time in the company's time zone (`system.time_zone`); the
  route sends the PDF and the screen opens it with `openPdfPreview`; the walkthrough checks it opens with pages. A
  new layout is a new `.hbs` using the shared partials; the shared CSS and partials change only with the owner's
  approval.
- **Never a secret in a printout**: no vault value, password, code or key. The offboarding checklist lists labels
  and scopes only.
- **The printouts**: `static-table-list` (every Static Table, P1); `project-sheet` and `works-done-report` (WP3; WP4
  adds the environments section); `server-sheet` and `renewals-report` (WP4); `offboarding-checklist` (WP6);
  `task-report` (WP8); `sprint-report` (WP9); `timesheet` (WP10); `invoice` and `billing-report` (WP11);
  `user-guide-book` (G1).
- A PDF holds 3,000 lines at most (a 422 asks for narrower filters), as CIRERMS.
- On shared hosting Chromium unpacks into `PDF_TEMP_DIR`, a folder inside the app; S0 checks that it runs within the
  host's memory limits. If it does not, the owner decides before P1 starts.

### What P1 built, and how a module adds its printout

- **The renderer** (`src/shared/printouts/`, copied from CIRERMS): `index.js` fills a template with Handlebars and
  `browser.js` keeps one shared Chromium (a pool of `PDF_TAB_POOL_SIZE` tabs, closed after `PDF_BROWSER_IDLE_MS` idle,
  restarted after `PDF_BROWSER_MAX_PAGES` PDFs or a crash, a timeout on every PDF). The page's files come only from
  `src/templates/printouts/` and the mark from `public/assets/logo.svg` (request interception; every other request is
  refused). It exports `renderPdf(name, data, { landscape })`, `checkLines(total)` (422 `TOO_MANY_LINES` above 3,000),
  `sendPdf(res, { buffer, fileName })` (inline, `application/pdf`, `nosniff`, `Cache-Control: private, no-store`),
  and `today()` / `todayIso()` (the date in `system.time_zone`).
- **The templates** in `src/templates/printouts/` are byte-for-byte D3's and D4's in `docs/design/printouts/` (the
  `.hbs` files, partials, `printout.css`, `helpers.js` and fonts; not the samples or `render.js`). A design change goes
  into `docs/design/printouts/` first, with the owner's approval, and is then copied across.
- **The footer's time** is written in `system.time_zone`: `generatedAt` defaults to now; a `Date` or an ISO time with a
  zone is converted, a `yyyy-mm-ddThh:mm` string is printed as it is.
- **The preview**: `openPdfPreview({ url, title, filename })` (`js/ui/pdf-preview.js`, also exported by
  `js/ui/index.js`) fetches the PDF through the api client and shows it; an error (a 403, the 422 over the line limit)
  shows its message in the preview and a toast.
- **Adding one, step by step** (WP3 to WP11):
  1. In the service, a function that returns the rows the screen's filters match, **not paged**, after
     `printouts.checkLines(total)` on the filtered count (count first, so a list that is too long is refused before it
     is read). It takes the same query values as the list.
  2. `<module>.printouts.js`: turn that into the template's shape (its `.sample.json`), with `generatedBy`, a
     `subtitle` such as `"12 entries | Printed " + await printouts.today()`, the `filters` the list used, and return
     `{ buffer: await printouts.renderPdf('<template>', data), fileName: 'OIS_<what>.pdf' }`. Never a secret.
  3. The route, before any `/:id` route, with the screen's view privilege:
     `router.get('/print', requirePrivilege(screen, 'view'), async (req, res) => sendPdf(res, await printX(query, req.user.fullName)))`.
     Read `req.query` values as strings (Express 5).
  4. The screen: a **Print** button (`variant: 'blue'`, icon `printer`, as the demo) that calls
     `openPdfPreview({ url: '<route>?<the filters on screen>', title: '<the demo's preview title>', filename })`.
  5. The walkthrough: the PDF answers (`%PDF-`, inline, nosniff), its text holds the rows and the footer (read with
     `pdfjs-dist`, as `tests/e2e/printouts-walkthrough.js` does), the 403 without the privilege, and Print opening the
     preview with pages at 1440 and 390 px, light and dark.
- **Print List** (Static Tables): `GET /api/tables/<slug>/print?q=&status=` (`tables.<slug>` view), the
  `static-table-list` template, from `tables.service.js` `printRows` and `tables.printouts.js`. Its columns follow the
  table's config (No, Name, Code, the other listed columns, Colour, System, Active), so a new table needs no change.

## CI and deployment

- **`.github/workflows/ci.yml` runs on every push to every branch** (C1), in three jobs:
  1. **Rule checks** (`npm run checks`, `scripts/checks/run-all.js`; plain Node and git, no `npm ci`, seconds):
     `colours.js` (no white, hex, literal `rgb()` or Tailwind palette colour in `public/`, outside `input.css`, the
     built `output.css`, the manifest and `choices.js`; a colour through a token, `rgb(var(--x))`, is allowed),
     `choices.js` (identical to `master`'s), `files.js` (no `.env`, key file, backup, dump or written personal data
     in the tree), `commits.js` (no Co-Authored-By, session line or link, or forbidden tool name in the branch's
     commit messages; the names come only from the repository variable `FORBIDDEN_WORDS` that the owner sets, so they
     are never written in the code; CI fails while it is empty), `secrets.js` (a scan of the lines the branch adds;
     it never prints a value) and `design.js`. Each runs on its own and on a laptop too.
  2. **Walkthroughs**, once every rule check passes: every `tests/e2e/*-walkthrough.js` as its own job, all at once,
     each on a fresh MySQL 8 (a service) with the demo seeds and a vault key made in the job, each failing over
     5 minutes. A push that changes only Markdown files after an earlier push skips them.
  3. **Layout check** (`demo:build`, `layout:check`), only when a push changes `docs/design/` or the layout rules.
  `node_modules` and Playwright's Chromium are cached, and a newer push to a branch cancels its run still going. The
  run's summary page says which check or walkthrough failed and why; a failed walkthrough keeps its logs 7 days.
- A red run is reported by the administrator's check; CI never merges, and nobody opens pull requests for it.
- **No deploy workflow** (owner, 10/12/2026): the developers deploy by hand (`docs/runbooks/deployment.md`). CI
  holds no host credential.

## The user guide and the handbook

- **The user guide** (G1, G2): chapters in Markdown in `docs/manual/`, pictures in `docs/manual/img/<chapter>/`;
  shown in the app (`#guide`, the Ctrl+H panel) cut to the reader's privileges, searchable, and as a PDF book. As
  CIRERMS: **a change to a screen retakes its pictures** (`npm run guide:shots -- --stale`) **and corrects its
  chapter** (`npm run guide:check`). Pictures use demo data only; a vault picture shows masked values only.
- **What G1 built.** `src/modules/guide/`: `guide.format.js` parses a chapter, `guide.store.js` reads and checks them all,
  `guide.cut.js` cuts them to the person's privileges, and everything sent (pages, search, pictures, the book) comes from that
  cut. A section names its screen (`screen=projects.list`); a task, step, note or row names what it needs
  (`{needs="projects.list add"}`). How to write one: `docs/manual/README.md`.
- **The module is `public: true`** and guards its own routes with `requireAuth`, as `profile`: the guide is for every signed-in
  person, and its page in `nav.js` is `open: true`. Never send a part of a chapter that did not come from `cutFor(user)`.
- **The panel** (`js/shell/guide-panel.js`) stands beside the page, not over it, and leaves the page at least 884 px: the menu
  folds below 1600 px (`holdFold` in `rail.js`), and below 1366 px the panel lies over the page.
- **`npm run guide:check` fails** for a screen in `nav.js` with no section. Every screen has
  one since G2, so `NOT_WRITTEN` in `scripts/guide/check.js` is empty. **A new screen is never added to it.**
- **What G2 wrote**: a chapter for each area in the menu's order (Dashboard, Projects, Clients, Works Done, Tasks, Backlog and
  Sprints, Time, Hosting, Vault, Billing, Search and Imports, Administration). A project's Environments and Secrets tabs are in
  Hosting and Vault. A link to Works Done is written `#/works-done`: without the slash it reads as a part of the guide.
- **Pictures of the sign-in side** use invented answers (`scripts/guide/answers.js`), never a real 2FA key or recovery code; `mask`
  in a picture's spec hides anything else that must not be read.
- **The book's template** (`user-guide-book.hbs` and `.css`) is CIRERMS's in the printouts' style. It is not in
  `docs/design/printouts/`, which is frozen, and the shared printout files are unchanged.
- **The technical handbook** (K1): `docs/development/` (setup, architecture, modules, database, testing, frontend)
  and `docs/runbooks/` built into one Word file and one PDF in `docs/handbook/` (`npm run docs:book`).
- **What K1 built.** `scripts/docs-book/` (from CIRERMS): `model.js` reads `docs/README.md`, then each folder's README and the
  files in the order it names them; `html.js` and `word.js` draw the two books; `build.js` writes them. A file added to either
  folder joins by itself: name it in that folder's README. The books are never edited by hand.
- **`npm run docs:book -- --check`** fails on a link to a file or a heading that is not there. The PDF needs no database. With
  LibreOffice on the machine the Word file's contents carry their page numbers at once; without it Word fills them in.
- **The tutorial in `docs/development/modules.md` is runnable code.** A change to the kit, the guards, the walkthrough helpers
  or another part it uses means following it again on a fresh clone.
- **The handbook's template** (`docs-book.hbs` and `.css`) is only in `src/templates/printouts/`, as the user guide's book.
- Once G1 and K1 are merged, every package that changes a screen updates its chapter and pictures, and every package
  that changes how things are built or run updates `docs/development/` or the runbooks, then rebuilds the books.

## Hosting (shared cPanel)

- **The accepted risk**: on shared hosting the provider can in principle read the files and environment, master key
  included. The vault's encryption protects against a database leak or a stolen database backup, not against the
  host. This stands until the move to a server we control (plan, section 1).
- The app runs as a cPanel Node.js app (Passenger), which may stop or restart the process at any time: **no
  in-process timers are relied on**. Work that runs on a schedule is a cron job: `scripts/cron/daily.js` runs every
  job registered in `src/shared/jobs` (each in its own transaction, actor `SYSTEM`; a `job_runs` row per job and day,
  so a second run the same day sends nothing twice), and `scripts/cron/backup.js` runs nightly.
- **Backups**: a nightly `mysqldump`, compressed and encrypted with `BACKUP_KEY` (not the vault key), **together with
  `storage/photos/` and `storage/logos/`** (owner, 10/12/2026: restored with the database), kept in `storage/backups/` for
  14 days and copied off the server. The vault key is never stored with a backup; its offline
  copies are held by two administrators. Built in WP2 (`src/shared/backup/`, `scripts/cron/backup.js`): one file a
  night, `ois-backup-<UTC time>.tar.gz.enc`, a plain tar (`manifest.json`, `database.sql`, `photos/`, `logos/`) gzipped
  and encrypted with AES-256-GCM through `src/shared/crypto/aes-gcm.js` (which refuses a `BACKUP_KEY` equal to a vault
  key). Only those entries are ever added: never `.env`, a key file, other backups, mail or imports. A failure e-mails the
  active administrators and exits non-zero. `npm run backup:restore -- <file> --check` checks a backup;
  without `--check` it restores into an **empty** database (`--force` to load over one) and puts the photos and logos
  back. The steps: `docs/runbooks/database-recovery.md`. `mysqldump` and `mysql` run as programs (`MYSQLDUMP_PATH`,
  `MYSQL_PATH` when not on the `PATH`), with the password in a temporary owner-only file, never on the command line.
- **Access gate**: an IP allowlist (cPanel IP Blocker or `.htaccess`) or Cloudflare Access in front of the app if the
  host allows it (S0 finds out). Whatever the answer: 2FA, rate limits, lockout and a strict CSP.
- Configuration (paths, database, mail, key location, `PDF_*`) comes only from `.env` or the cPanel app's variables.
  No cPanel-only feature in the application: moving to a VPS is a deployment task, not a rewrite
  (`docs/runbooks/vps-migration.md`).
- What the host allows (Node version, terminal, SSH, cron limits, SMTP limits, Chromium, memory, what its backups
  include) is recorded in `docs/runbooks/hosting.md` by S0.

## Not carried over from CIRERMS

- Anything navy: ratings, the modules built on them, the crest and the naval palette, the rating search select.
- "Every account belongs to a rating": accounts stand alone here.
- The legacy maps (`docs/legacy/`): there is no old system to trace.
- `SameSite=None` cookies for embedded previews: `SameSite=Strict` here.
- Demo accounts in every environment: demo data here is development-only.

## Open items

- The plan's open questions: the access gate, the interim vault policy, the two key custodians, the host's limits
  (all in `docs/PLAN.md`, section 10).
- Whether Chromium runs on the shared host, and how the deploy workflow reaches it (S0 finds out).
- The `FORBIDDEN_WORDS` repository variable (the owner sets it).
- Placeholder numbers kept as settings until the owner sets them: lockout (5 tries, 15 minutes), reveals per hour
  (30), re-authentication (15 minutes), rotation warning (180 days), reminders (30 and 7 days), the time edit window
  (31 days), payment terms (30 days).
- The real billing values: the currency (placeholder `NGN`), VAT (placeholder 0 until the owner sets it), the invoice
  prefix (placeholder `INV`), the default hourly rate (empty), and the company's details and payment details printed
  on invoices.
- Where backups are copied off the server.
