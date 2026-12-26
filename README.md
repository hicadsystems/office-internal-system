# Office Internal System

The company's internal system for the work we deliver: **projects** from start to delivery (and the works-done list
that follows), the **hosting** each one runs on, a **password vault** for the credentials to reach it, the **tasks**
and **sprints** inside each project, the **time** spent on them, and the **invoices** that bill it. A **HTML5 +
Tailwind CSS + vanilla ES modules SPA** on **Node.js (Express) + MySQL**, built to the CIRERMS standard and hosted on
shared cPanel for now, ready to move to a VPS.

> **Status (06/12/2026): the skeleton (S0) is built, not yet deployed.** Sign in, the forced password change, the
> session lock, Manage Users, Manage Roles, the Audit Trail and an empty Settings page run on Express 5 and MySQL, with
> the vault's crypto core, the daily jobs and the host check; the look is a neutral placeholder until D1's design is
> merged. The plan is `docs/PLAN.md` (Revision 2); the work is handed out in `docs/waves/`. Each package updates this
> file with what it built.

---

## 1. What it does

| Area | Pages | Package |
|---|---|---|
| Accounts | Sign in with 2FA (every user), first sign-in (password and 2FA enrolment), Forgot Password, the session lock | S0, WP1 |
| Administration | Manage Users, Manage Roles, Audit Trail, Static Tables (each with Print List), Settings | S0, WP1, WP2, P1 |
| Projects | Projects and their record (members, repos, stack, links, environments, activity), Clients, Works Done; the project sheet and works-done report | WP3 |
| Hosting | Servers ("what runs here"), Domains and renewals, environments and their deployment history; the server sheet and renewals report | WP4 |
| Search and imports | Ctrl K across projects, clients, repos, URLs, domains and server IPs; Excel imports | WP5 |
| Vault | Secrets by project, environment, server and company; reveal with re-authentication; grants; the offboarding checklist | WP6, WP7 |
| Tasks | Board, list, My Tasks, comments and mentions, e-mail notifications; the task report. Built in-house | WP8 |
| Sprints | The backlog, planning, starting and completing a sprint, points, the burndown; the sprint report | D4, WP9 |
| Time | My Time (a week at a glance), a timer, time on each task, Team Time for leads and administrators; timesheets | D4, WP10 |
| Billing | Rates, invoices drafted from logged time and fixed lines, issuing, voiding, payments, e-mailing an invoice; the billing report (administrators only) | D4, WP11 |
| Dashboard | Tiles for projects, renewals, deployments, tasks, sprints, hours, billing and the vault's health; Excel and CSV exports | WP12 |
| Printouts | PDFs made on the server from approved templates, opened in the app's own preview | D3, P1 and each module |
| Installable app | Installs on a phone or desktop; an offline page and an update banner | X1 |
| User guide | In the app (Ctrl+H, `#guide`), cut to each person's privileges, searchable, and as a PDF book | G1, G2 |
| Handbook | Developer documents and runbooks, built into one Word file and one PDF | K1 |
| CI | Rule checks and every walkthrough on every push; deploys are done by hand (no deploy workflow) | C1 |

Two roles are seeded: **Administrator** (everything) and **Developer** (every project and task; edits their own work
and the projects they belong to; logs their own time; reaches secrets through project membership). A project's
**lead** also reaches its production secrets, manages its members, plans its sprints and sees its team's time.
Billing is the Administrator's alone.

The **Static Tables** (Administration, WP2) hold the lists the other screens pick from: project statuses and types,
engagement types, environment types, deployment statuses, the tech stack, and task statuses, types and priorities, each
with a colour from the design's tokens. Only administrators change them. The rows the code depends on are **system
rows** (a lock in the list): they cannot be deleted and their code and category cannot change, but they can be renamed
and recoloured. A row in use is never deleted: it is made inactive.

**Projects** (WP3) are one record from start to delivery: Projects (every project but the Legacy stubs, which the Status
filter shows), a project's record with its Overview, Members, Repos, Stack, Links and Activity tabs, **Clients** with
their contacts, and **Works Done** (the completed category, newest first). Every Developer sees every project; its
members, its leads and administrators edit it, its repos and its stack; only its leads and administrators manage its
members and links, change its logo and reopen it; only administrators delete one (a soft delete). A project may have
more than one lead, and one at work keeps at least one. Entering the completed category sets the completion date and
leaving it clears it (the audit trail keeps the first). A project's optional **logo** (JPEG, PNG or WebP, at most 2 MB,
never SVG; kept as a 256 px PNG with its transparency in `storage/logos/`, backed up with the database) is its avatar
everywhere. **New Legacy Stub** records an old system with only a name. Print is the project sheet on a record and the
works done report on Works Done.

**Hosting** (WP4): **Servers** (the VPSs and hosting accounts projects share, with "What Runs Here"; their credentials
live once, in the vault), each project's **Environments and Deployments** tab (type, lifecycle and an append-only
deployment history, with **Log Deployment** in one click), and **Domains** (soonest first, with expiry pills at 30 and
7 days, the SSL certificates renewed by hand, the environments each serves and **Mark Renewed**). Every Developer sees
them; an administrator or the project's lead adds and decommissions environments; the project's members, its leads and
administrators log deployments, which are never changed or deleted; a server any environment names is never deleted.
The daily job `hosting.renewals` e-mails the administrators and the leads of the projects concerned 30 and 7 days before
a domain, a hand-renewed certificate or a server renews (the `hosting.reminder_days` and `hosting.reminder_days_final`
settings), once per item. Print is the server sheet on a server, the **Renewals Report** on Servers and Domains (the next
90 days by default), and the project sheet now lists each environment with its last deployment.

**Search and imports** (WP5): **Ctrl K** (the top bar's search, the phone header's search button) finds screens and,
from 2 characters, records: projects (by name or task prefix), clients, servers by name or **IP** (each saying what runs
on it), environments and repos by **URL**, domains, and tasks by key or title (WP8). It returns only what the person may view, never anything from the
vault, and each result opens its record. **Administration → Imports** (administrators only) loads clients, projects and
servers from Excel: pick the type, **Download Template**, **Choose File**; every row is read and checked first (problem
rows by row, field and problem, and **Download** gives them as a file to fix); **Import** writes the ready rows in one
transaction, each with its audit row. Lookups (a client, a status, a type, a lead) are matched by code or name; one not
found is a problem row, never a guess. The file is at most 5 MB and is deleted from `storage/imports/` as soon as it has
been read.

**The vault** (WP6) keeps the credentials, encrypted in the app (AES-256-GCM; the database holds only ciphertext, and
the master key never goes in it). A secret is made from a template (VPS, cPanel, Database, or Generic key and value
pairs, with notes) and belongs to a project, an environment, a server or the company. Lists show its label, template,
scope and last rotation, never a value: a project's **Secrets** tab (its own secrets, one card per environment and the
**Production Grants**), a server's **Secrets** card, the **Vault** page (every secret the person reaches; the rest show
"Not allowed") and **Company Secrets** (administrators). Who reaches what is decided in one place
(`src/modules/vault/vault.access.js`): administrators everything; a project's lead all its secrets; a member its
non-production ones, and production only through a grant (to one secret or a whole production environment, with an
optional last day; granted and revoked by an administrator or the lead); a server's secrets the leads of projects running
on it. **Reveal** asks the person to confirm their password or a 2FA code (it lasts `vault.reauth_minutes`), allows
`vault.reveals_per_hour` reveals a person an hour, is recorded as `REVEAL`, and shows the values in the secret's dialog
with **Copy**; closing or **Hide** forgets them. **Edit** re-encrypts the whole payload (a changed password sets the last
rotation), **Mark Rotated** sets it without a change (amber after `vault.rotation_days`), and **Wipe** destroys the value
and keeps the row for the trail. The **Offboarding Report** (administrators) lists every secret a person revealed and
whether it was rotated since: Print is the CONFIDENTIAL checklist, Export the same rows in Excel, never a value.
`node scripts/vault/rotate-key.js --new-key` rotates the master key (see *Commands*).

**The vault's operations** (WP7, administrators). **Vault → Import Passwords** is the one-time move of the passwords kept
in spreadsheets: pick a template (VPS, cPanel, Database or Generic; **Download Template** gives its columns), choose the
file, **map its columns** (each to Label, Scope, a template field, Notes or Ignore; the matching names are chosen for you),
then a **preview with every value masked** (problem rows by row and column: an unknown scope, an empty label or password,
a label already in that scope), **Import** (one transaction; each secret encrypted and audited as `INSERT` without its
value) and the **closing checklist** (change each imported password, delete the spreadsheet and the chat and e-mail
copies). The file is read in memory and never saved on the server. **Vault → Restore Drill and Keys** keeps the restore
drill's history (**Record Drill**: date, who, Passed, Partly or Failed, notes), warns when the last drill is older than
`vault.drill_days` (90; the daily job e-mails the administrators on Mondays until one is recorded), and lists the two
**key custodians** with the date each took their copy and last checked it (**Record a Check**); **Name Custodian** and
**Change** set who holds each copy, and a holder who is no longer an active administrator is flagged. Names and dates only:
never a key. The runbooks: [restore drill](docs/runbooks/restore-drill.md), [key custody](docs/runbooks/key-custody.md),
[moving to a VPS](docs/runbooks/vps-migration.md).

**Tasks** (WP8) are each project's work items, keyed by the project's prefix and a number (`FLT-42`; a new task takes the
project's next number inside its transaction, and a number is never given again, not even after a delete). **Tasks →
Board** shows one project at a time (the picker, and the Assignee, Type and Priority filters) in columns by status,
grouped by category (To Do, In Progress, Done), every task of a column (a board is not paged); a card is dragged to
another column on a desktop, or moved with **Move** (from the keyboard, and on a phone, where the status chips show one
column at a time). **List** is 10 a page with search by key or title and the Project, Assignee, Status, Priority and Type
filters; **My Tasks** is the list of what is assigned to the person and not done, soonest first, under Overdue, Due This
Week and Later. A project's record gains a **Tasks** tab (its tasks, the next key, Open the Board, New Task). A task opens
in its dialog: status, priority and type, the description, **subtasks one level deep** (Add Subtask), **comments with
@mentions** and the **Activity** tab (the audit trail in plain words), with Edit and Delete. Every Developer sees every
task; the project's members, its leads and administrators add and change its tasks; anyone who sees a task comments on
it, and only a comment's author edits it; administrators and the project's leads delete (a soft delete: its subtasks go
with it). A person assigned a task or mentioned in a comment gets an e-mail once the change is saved (a failure to send
never undoes it); the daily job `tasks.due` e-mails each person their tasks overdue and due tomorrow, once a day. Ctrl K
finds a task by its key or title. **Print** on each Tasks page is the task report (the page's filters, the tasks not done
when no status is chosen, grouped by project), and the project sheet now shows Tasks Open.

**Sprints** (WP9) belong to one project and hold only its tasks. **Backlog and Sprints** (`#sprints`) shows one project at
a time: its **active sprint** (dates, days left, goal; its tasks, points and points done), then each **planned sprint**,
then the **Backlog** (its tasks in no sprint and not done), then the **closed sprints** with Print; each list is 10 a page.
A task moves between them with **Move to Sprint** (a row's menu, and Work on This Task in the task's dialog) or by dragging
its row to another section on a desktop. Administrators and the project's leads add, edit, **Start** and **Complete**
sprints and delete a planned one (its tasks go back to the backlog); the project's members move its tasks. A project has
**one active sprint at a time**. Start records what the sprint holds (committed) and writes the day's snapshot;
**Complete** sends the unfinished tasks to a planned sprint or the backlog, records them and the done tasks as they were,
writes the final snapshot and closes the sprint, which then never changes. The daily job `sprints.snapshot` writes each
active sprint's snapshot once a day: the **burndown** (points left a day against the ideal line) in the sprint's dialog
reads them. A task gains **Sprint** and **Points** (optional, 0 to 100) in its dialog and form, a card shows its points,
and the board's **Sprint** filter opens on the project's active sprint. **Print** on a sprint is the sprint report.

**Time** (WP10) is kept in whole minutes and shows as `h:mm`. **My Time** (`#time/mine`) is a week from Monday (today
ringed): each day's entries as small cards (the time, the project with its logo, the task and note, Not billable, a lock
when on an invoice) with the day's total and **Log**, then this week, billable and not billable; Previous and Next
week; on a phone a strip of the week's days, one day at a time. **Log Time** takes the date, a project the person
belongs to (an administrator: any), an optional task of that project, hours and minutes, Billable (ticked by default)
and a note; an entry is 1 minute to 24 hours, a person's day holds 24 hours in all, and no date is in the future. The
author edits and deletes their own entries, administrators anyone's; time more than `time.edit_days` days old (a
setting, 31) is added or changed only by an administrator, and **an entry on an invoice never changes**. The **timer**
(one a person) keeps only when it started on the server, so it survives a reload or another device; while it runs a
green chip shows the time in the top bar on every page, and **Stop** opens Log Time filled in (the start date, the
minutes rounded up) for the person to check and save. A task's dialog gains a **Time** tab (who logged time on it,
their days and the total) and **Start Timer** (or Stop Timer) and **Log Time** under Work on This Task. **Team Time**
(`#time/team`) shows an administrator everyone's time and a lead the time on the projects they lead (anyone else
sees none): from and to, the Person, Project and Billable filters and a search of the notes, the totals **by person**
and **by project**, then the entries, 10 a page; `?filter=unbilled` lists the billable time on no invoice. **Print** on
My Time and Team Time is the timesheet (the entries by day, the time by project, signatures), and the sprint report now
shows its Time Logged and each done task's time. For administrators, Team Time also says how much billable time is on no
invoice, with **Draft an Invoice**.

**Billing** (WP11) is the administrators' alone. **Invoices** (`#billing/invoices`) opens on what is outstanding, overdue
and paid this month, then a table at every width, 10 a page, filtered by client, status and year and searched by number or
client; `?filter=outstanding` and `?filter=overdue` are the dashboard's links. **New Invoice** (a client with billing
details, one of its projects or all, a period) makes a **draft** with the period's billable time that is on no invoice:
one line a person, project and rate, the minutes × the hourly rate ÷ 60, rounded once. **Add Time** and **Add Fixed Line**
add to it; removing a line, or one entry behind it, releases the time; **Preview** is the PDF marked DRAFT. **Issue** gives
the next number of the year (`INV-2026-0001`), the dates and the VAT, and freezes it: **an issued invoice never changes**.
A mistake is **voided** with a reason (it keeps its number, and its time is free again) and a new invoice issued. **Record
Payment** takes no more than the balance; a wrong payment is removed with a reason, and an invoice that has payments is
voided only once they are removed. **E-mail Invoice** sends the PDF to the client's invoice e-mail after a confirmation
that names it. Paid, part paid and overdue are worked out, never stored, and the invoice's **History** comes from the Audit
Trail. **Print** on Invoices is the billing report (the invoices the filters match, what is owed by age, the time not yet
invoiced). **Rates and Billing Details** (`#billing/rates`) holds each client's bill-to text and invoice e-mail and every
hourly rate with its history; the most specific one valid on an entry's day prices it: the person's on the project, the
project's, the client's, then the default in Settings. The daily job `billing.overdue` e-mails the administrators the
invoices that became overdue that day. The currency, VAT, payment terms, number prefix, default rate and the details
printed on invoices are in **Settings**, Billing: **placeholders until the owner sets them**.

The **Dashboard** (`#dashboard`, WP12 and D6) has three parts, each figure opening its filtered list. **Four main tiles**:
active projects, renewals due in 30 days or expired, deployments in 7 days and works done. **At a glance**, one row of small
cards that scrolls sideways: my open tasks, the active sprints and my hours this week and, for administrators only, secrets
not rotated in `vault.rotation_days`, the last restore drill, billable time not invoiced, the amount outstanding and the overdue
invoices; those that need attention come first, and nothing is coloured when nothing is late. Under them, **Recent
Deployments** and **Renewals**, five rows each with View All. A person sees only what they may open. The list a tile opens has `?filter=` on its address
and a strip naming the filter, with **Clear Filter**: `#projects` (`active`, `deployed7`), `#domains` and `#servers`
(`due30`), `#tasks/mine` (`open`, `overdue`), `#sprints` (`mine`), `#vault` (`rotation`), `#time/team` (`unbilled`) and
`#billing/invoices` (`outstanding`, `overdue`).

**Export** (WP12) is on Projects, Works Done, Clients, Servers, Domains, a project's Environments, the Tasks pages, My Time,
Team Time and, for administrators, Invoices (**Export** and **Export Payments**): Excel or CSV, the list as filtered, every
row and not only the 10 on screen. In Excel a date is a date and an amount a number; a CSV writes dates as `yyyy-mm-dd`. No
secret is ever in an export.

**Printouts** (P1) are PDFs made on the server from D3's approved templates (`src/templates/printouts/`, Handlebars)
by Chromium (`src/shared/printouts/`, `renderPdf`), and opened in the app's own preview (`js/ui/pdf-preview.js`):
Close, Download PDF and Print, never a new tab. On a desktop the browser's own viewer shows the PDF with its toolbar
hidden; on a phone PDF.js (served from the app at `/vendor/pdfjs`) draws the pages. The footer names who printed it and
when, in the company's time zone (the `system.time_zone` setting). A printout holds the whole filtered list (it is not
paged) up to **3,000 lines**; above that it is refused with a message asking for narrower filters. Each Static Table's
**Print** is its Print List (`GET /api/tables/<slug>/print?q=&status=`, the table's view privilege); the other modules
add theirs as `CONVENTIONS.md`, *Printouts*, says. `npm run check:host` makes one through the same renderer.

**The installable app** (X1): the system opens in its own window, with its own icon, like any other app. It needs the
site's `https://` address (or `localhost`), and it is still the same system: it needs the server for everything, and **no
record, photo, PDF, export or secret is kept on the device**.

- **On a desktop** (Chrome or Edge): open the account menu and press **Download App**, or press the install icon at the end
  of the address bar.
- **On an Android phone** (Chrome): the account button, then **Download App**; or the browser's menu, then Add to Home
  screen.
- **On an iPhone or iPad** (Safari): Share, then **Add to Home Screen**. Safari makes no offer, so Download App does not show.

Download App shows only while the browser offers to install, and not in the installed app. After a deployment, **"A new
version of the Office Internal System is ready."** shows across the top: **Reload** opens the new version, the cross hides
the banner until the app is opened again, and nothing reloads by itself. With no network an amber banner says changes
cannot be saved, a page that cannot load says so and loads again when the connection returns, and the app opened offline
shows **You Are Offline** until the server answers. While developing, a changed file under `public/` is a new version too:
press Reload in the banner, or tick *Update on reload* in the browser's developer tools (Application, Service workers).

**The user guide** (G1) says how to use the system, and sends each person only the parts their privileges allow: the server
cuts the pages, the search, the pictures and the book alike. Open it from the account menu (**User Guide**, `#guide`) or, on
a desktop, with **Ctrl+H**, which shows the part for the page in view beside it. A link in a step opens its screen and leaves
**Back to Guide**. The search takes 2 characters and gives at most 10 results. The pictures follow the reader's device and
theme. **Download PDF Book** makes the same guide as a PDF, with a contents page and the set of pictures the person picks.
The chapters are Markdown files in `docs/manual/`; its [README](docs/manual/README.md) says how to write one. Getting Started
is written; the other chapters come with G2. The app reads `docs/manual/` as it runs, so a deployment must include it.

## 2. Tech stack

| Layer | Choice |
|---|---|
| Frontend | `public/`: `index.html` (sign in), `app.html` (the shell), screens in `public/js/sections/` drawn with the component kit in `public/js/ui/`; Tailwind CSS v3 precompiled to `public/css/output.css`; Lucide icons from one sprite. No framework, no build chain, no CDN |
| Backend | Node.js 20 + Express 5, module-first (`src/modules/<module>/`), each module in three layers: `*.routes.js` → `*.service.js` → `*.repo.js` |
| Database | MySQL 8 (or MariaDB 10.11+) through `mysql2`, parameterised SQL, no ORM; `-- UP` / `-- DOWN` migrations with checksums (`migrate.js`) |
| Security | JWT in an HttpOnly `SameSite=Strict` cookie naming a session row; TOTP 2FA (`otplib`) with recovery codes; Forgot Password by e-mailed code; `bcryptjs`; `helmet` with a strict CSP; rate limits and lockout; AES-256-GCM for the vault (Node's `crypto`) |
| Printouts | Handlebars templates made into PDFs by Chromium (`puppeteer-core` + `@sparticuz/chromium`); shown in the app's preview (PDF.js on phones) |
| Mail and jobs | `nodemailer` through the cPanel mailbox; daily and nightly cron scripts (`scripts/cron/`), no in-process timers |
| Imports and exports | `exceljs` |
| Installable app | A web app manifest and a service worker that caches only the app's own static files |
| CI | GitHub Actions: rule checks and every Playwright walkthrough on every push. No deploy workflow: deploys are by hand |
| Hosting | A cPanel Node.js app (Passenger) now; a VPS later. Docker for local development |

## 3. Documentation

- [CONVENTIONS.md](CONVENTIONS.md): the binding rules (stack, layout, database, frontend, access, the vault, printouts,
  CI, the guide and handbook, hosting).
- [CLAUDE.md](CLAUDE.md): the brief for AI coding sessions working in this repository.
- [docs/waves/README.md](docs/waves/README.md): every package, its order, its branch, its model and effort, the rules,
  checks and report note.
- [docs/PLAN.md](docs/PLAN.md): the plan (Revision 2, with a note of what changed since) and the status of every
  package.
- `docs/design/demo.html`: the approved look and pages (D1, D2, D4); `docs/design/printouts/`: the approved printouts
  (D3, D4).
- [docs/manual/](docs/manual/README.md): the user guide's chapters and pictures, and how to write them (G1, G2).
- [docs/README.md](docs/README.md): the index of all the documentation, for whoever builds or runs the system (K1).
- [docs/development/](docs/development/README.md): the developer documents (K1): [local setup](docs/development/setup.md),
  [architecture](docs/development/architecture.md), [creating and maintaining modules](docs/development/modules.md),
  [the database](docs/development/database.md), [the frontend](docs/development/frontend.md) and
  [testing](docs/development/testing.md).
- [docs/handbook/](docs/handbook/README.md): the technical handbook, the developer documents and the runbooks as one Word
  file and one PDF (K1). `npm run docs:book` rebuilds both.
- [docs/runbooks/](docs/runbooks/README.md): [troubleshooting](docs/runbooks/incident-troubleshooting.md), [hosting](docs/runbooks/hosting.md), [deployment](docs/runbooks/deployment.md),
  [database recovery](docs/runbooks/database-recovery.md), [restore drill](docs/runbooks/restore-drill.md),
  [key custody](docs/runbooks/key-custody.md), [moving to a VPS](docs/runbooks/vps-migration.md).
- `docs/reports/`: one report note per package.
- CIRERMS (`hicadsystems/cirerms`): the standard this project follows; its `CONVENTIONS.md` holds the full frontend
  and printout rules.

## 4. Quick start (development)

1. Node.js `>= 20`, and MySQL 8 in Docker:
   ```bash
   docker run -d --name ois-db -e MYSQL_ROOT_PASSWORD=rootpw -e MYSQL_DATABASE=ois -e MYSQL_USER=ois -e MYSQL_PASSWORD=ois_password -p 3306:3306 mirror.gcr.io/library/mysql:8.0
   ```
   Once it has started, let the app sign in to it without TLS ([why](docs/development/setup.md#2-the-database)):
   ```bash
   docker exec ois-db mysql -uroot -prootpw -e "ALTER USER 'ois'@'%' IDENTIFIED WITH mysql_native_password BY 'ois_password';"
   ```
2. Configure:
   ```bash
   cp .env.example .env
   ```
   Set the database credentials above and a long random `JWT_SECRET`.
3. Make a development vault key (written where `VAULT_KEY_FILE` points; never commit it):
   ```bash
   npm run vault:keygen
   ```
4. Install, build the database with its demo data, and start:
   ```bash
   npm ci
   npm run migrate:fresh
   npm start
   ```
5. Open **http://localhost:3000** and sign in with a demo account (section 8): the password, then a 2FA code.

## 5. Configuration (`.env`)

| Variable | Meaning |
|---|---|
| `NODE_ENV`, `HOST`, `PORT` | `production` on the host; it turns off demo seeds, `migrate:fresh` and debug pages |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_POOL_LIMIT` | The database |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | The session token |
| `SESSION_IDLE_MINUTES` | Minutes without use before the screen locks (default 15) |
| `VAULT_KEY_FILE` | The master key file (or `VAULT_KEY_<n>` and `VAULT_KEY_CURRENT`). Kept outside the folders cPanel backs up where the host allows it, and never with a database backup |
| `BACKUP_KEY`, `BACKUP_DIR`, `BACKUP_KEEP_DAYS` | The key that encrypts the nightly backup (64 hex characters; never the vault key, which the backup refuses), where backups are kept and for how many days (14) |
| `MYSQLDUMP_PATH`, `MYSQL_PATH` | `mysqldump` and `mysql` for the backup and the restore, when they are not on the `PATH` (`mariadb-dump` and `mariadb` are found too) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | The mailbox (Forgot Password codes, reminders, notifications). With no `SMTP_HOST`, development writes each message to `MAIL_DIR` (`storage/mail/`) instead |
| `PDF_CHROMIUM_PATH` | Printouts: a Chromium or Chrome to use. Empty on the shared host (the bundled `@sparticuz/chromium` is used, Linux only). On Windows an installed Chrome or Edge is found by itself |
| `PDF_TEMP_DIR` | Where the bundled Chromium unpacks and keeps its profile. On the shared host a folder inside the app (for example `/home/<user>/ois/.chromium`; `.chromium/` is ignored by git), because `/tmp` may not run programs. Empty: the system temp folder |
| `PDF_TAB_POOL_SIZE` | How many PDFs are made at once (2); the rest wait their turn |
| `PDF_BROWSER_IDLE_MS` | The browser closes after this long without a PDF (60000) |
| `PDF_BROWSER_MAX_PAGES` | The browser restarts after this many PDFs (300) |
| `PDF_TIMEOUT_MS` | The longest one PDF may take (60000) |
| `PDF_FONT_WAIT_MS` | How long a PDF waits for its fonts (5000) |
| `PDF_MAX_HTML_MB` | The largest page a printout may be before it is refused (10 MB) |

Business values that may change (lockout, reveal limits, re-authentication time, reminder days, the time zone printed
on PDFs, the time edit window, and billing's currency, VAT, payment terms, invoice prefix and the details printed on
invoices) are **settings** in the database, changed on the Settings page, not variables.

## 6. Commands

| Command | Does |
|---|---|
| `npm start` / `npm run dev` | Start the server (`dev` restarts on changes) |
| `npm run migrate:up` / `migrate:down [n]` / `migrate:status` | Apply, roll back or list migrations |
| `npm run migrate:fresh` | Drop everything, migrate and seed (refused in production) |
| `npm run migrate:make <block> <name>` | Scaffold a migration in your package's block (`npm run migrate:make 03 create_projects`) |
| `npm run seed` | Run the seeds (demo seeds outside production only) |
| `npm run admin:create` | Make the first administrator in production (prints a one-time password once) |
| `npm run vault:keygen` | Write a new vault key file |
| `node scripts/vault/rotate-key.js [--new-key] [--batch n]` | Key rotation (WP6): `--new-key` adds a new key version to `VAULT_KEY_FILE` and makes it current, then every secret and 2FA secret is re-encrypted to the current version in batches (each a transaction, audited `ROTATE` by `SYSTEM`); run it again without `--new-key` to finish after a failure. Keep the new key file's offline copies with the custodians |
| `npm run vault:custodian -- --copy A\|B --user <username> --since <dd/mm/yyyy>` | Name the administrator who holds copy A or B of the keys from the server, for a first install (the page does it too: Vault → Restore Drill and Keys; `docs/runbooks/key-custody.md`). Names and dates only |
| `npm run vault:restore-drill -- --make-canary` | Once, on the live system: the canary secret the restore drill reads (its value is random, not a credential) |
| `npm run vault:restore-drill -- <backup> --database <empty> --storage <empty folder> [--key-file <path>]` | The restore drill on a clean machine: restores the backup, then checks the schema, the canary with the key, and that the photos and logos read; PASSED, PARTLY or FAILED (`docs/runbooks/restore-drill.md`) |
| `node scripts/vault/seed-demo.js` | The demo secrets and grants alone (development only; `npm run seed` runs it too) |
| `npm run check:host` | Check the database, sessions, mail, encryption, one PDF and the photo images on this machine (prints no secret) |
| `npm run cron:daily` / `npm run cron:backup` | What the host's cron jobs run: the daily jobs, the nightly backup (the database, `storage/photos/` and `storage/logos/`, encrypted with `BACKUP_KEY`; kept 14 days; the administrators are e-mailed when it fails) |
| `npm run backup:restore -- <file> [--check]` | Check a backup (`--check` changes nothing) or restore it into an empty database, photos and logos included (`docs/runbooks/database-recovery.md`) |
| `npm run css:build` | Rebuild `public/css/output.css` after adding classes |
| `npm run icons:build` / `npm run icons:pwa` | Rebuild the icon sprite; rebuild the installable app's icons from the logo |
| `npm run demo:build` | Rebuild the design demo (`docs/design/demo.html`) |
| `npm run design:check` | Fail if `public/css/input.css` defines a colour or does not import `docs/design/tokens.css`, or if the mark differs from the design's |
| `npm run checks` | The CI rule checks on this machine: colours, `choices.js`, forbidden files, commit messages, secrets, design (`FORBIDDEN_WORDS="..." npm run checks` checks the names too) |
| `npm run layout:check` | Open every demo page and dialog at 360, 390, 820 and 1440 px; fail on a broken word, text in a sliver, anything cut off or a sideways scroll (needs Playwright and a built demo) |
| `npm run printouts:render` | Render D3's sample printouts to `docs/design/printouts/pdf/` |
| `npm run guide:shots [-- --stale]` | Take the user guide's pictures, or only those whose screen changed. Needs the app running on a fresh demo database and the machine's Playwright (`NODE_PATH=$(npm root -g)`) |
| `npm run guide:check` | Check the chapters against the screens: every screen has its section, every picture is there, every link works |
| `npm run docs:book [-- --check]` | Rebuild the technical handbook (Word and PDF), or only check the documents' links |

## 7. Deployment

The app runs as a cPanel Node.js app. In short (S0 writes the full runbook, `docs/runbooks/deployment.md`, and what
this host allows, `docs/runbooks/hosting.md`):

1. The developers deploy by hand (owner, 10/12/2026: there is no deploy workflow): the runbook gives the steps.
   Commands that work on the database, such as `npm run migrate:up`, run from a developer's machine against the
   host's database; the app is restarted with the Restart button on its cPanel page.
2. On a new install, `npm run admin:create`; the administrator signs in, changes the password and enrols in 2FA.
3. Cron jobs: `npm run cron:daily` once a day, `npm run cron:backup` once a night. Backups are copied off the server
   by hand until the owner decides where they go (`docs/runbooks/database-recovery.md`, which also says how to restore).
4. Limit the app by IP or put it behind Cloudflare Access if the host allows it.

**Shared hosting is an accepted risk**: the host can in principle read the key, so the vault protects against a
database leak or a stolen backup, not against the host. It stands until the move to a VPS
(`docs/runbooks/vps-migration.md`), after which the master key and the most sensitive credentials are changed.
Before the vault holds real data, and every quarter after, a **restore drill** proves a backup and the key bring it back
(`docs/runbooks/restore-drill.md`); the two administrators who hold the keys' offline copies follow
`docs/runbooks/key-custody.md`.

## 8. Demo accounts (development only)

The demo seeds (`src/db/seeds/demo/`) never run in production. Every password, e-mail address and 2FA secret below is
invented and exists nowhere but development:

| Username | Password | Role | Notes |
|---|---|---|---|
| `admin` | `Admin123` | Administrator | `admin@ois.example` |
| `lead1` | `Lead1234` | Developer | `lead1@ois.example`; leads Fleet Tracker and Greenfield Results (WP3) |
| `dev1` | `Dev12345` | Developer | `dev1@ois.example`; a member of Fleet Tracker |
| `dev2` | `Dev23456` | Developer | `dev2@ois.example`; leads the other demo projects (not Fleet Tracker or Greenfield Results) |
| `locked1` | `Locked123` | Developer | locked for a day after too many wrong passwords (an administrator can unlock it) |
| `inactive1` | `Inactive123` | Developer | deactivated |

The demo projects (`src/db/seeds/demo/004_projects.sql`) are at every stage: in progress, in QA, planned, on hold,
completed (two, in Works Done), cancelled, and a Legacy stub (Old Payroll (Access)) that Payroll Migration replaces.
The demo administrator is on no project: an administrator reaches every project anyway.
The demo hosting (`src/db/seeds/demo/005_hosting.sql`) has five servers, environments on several projects (two of them
decommissioned) with their deployments, and domains counted from the day it is seeded: one due in 5 days, one in 24 (with
its SSL renewed by hand) and one expired.
The demo vault (`scripts/vault/seed-demo.js`, run by `src/db/seeds/demo/006_vault.js` and encrypted with this machine's
key) has secrets on Fleet Tracker (its own, two on its Live environment and one on Staging), the Health Board's Live
environment, Greenfield Results, two servers and the company, one wiped and some long unrotated; `dev1` holds a grant to
Fleet Tracker's production database for 30 days and an expired one to its whole Live environment. Every value is visibly
fake (`demo-Not-A-Real-Pass-7`).
The demo time (`src/db/seeds/demo/009_time.sql`) is two weeks of working days for `dev1`, `lead1` and `dev2` on
their projects, billable and not, counted back from the day it is seeded, and a timer running for
`dev1` on FLT-3.
The demo billing (`src/db/seeds/demo/010_billing.sql`) is billing details and rates for four of the five clients and an
invoice in every state (draft, issued, part paid, paid, overdue, void), all invented.

Each has two-step sign-in on, with a fixed demo secret that `src/db/seeds/demo/002_accounts.js` writes (encrypted
with this machine's vault key, so run `npm run vault:keygen` before `npm run migrate:fresh`). The secrets are listed in
that file: add one to an authenticator app by hand to sign in, or let a walkthrough make the codes
(`tests/e2e/helpers.js`, `t.totpCode`). A code works once.

## 9. Tests and CI

Playwright walkthroughs, one per module, in `tests/e2e/` (`<module>-walkthrough.js`). Each runs on a fresh database
(`npm run migrate:fresh` first), checks the rules, privileges and audit rows through the API, every action through
the screens and every printout in the preview, on desktop and phone, light and dark, and finishes in 5 minutes at
most. CI runs the rule checks and then every walkthrough on every push (`.github/workflows/ci.yml`); the run's
summary page says which check or walkthrough failed and why. Run `npm run checks` before pushing. Unit tests that need
no database live in `tests/unit/` (`node --test tests/unit/*.test.js`); the vault's access table is proved there row by row and
billing's money and rate rules case by case, and their walkthroughs run them too. See
`docs/waves/README.md`, section 3, and `CONVENTIONS.md`, *CI and deployment*.
