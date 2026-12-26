# Developer Overview

For engineers who build or maintain the Office Internal System.

## Start here

1. [Local setup](setup.md): get the app running on your machine.
2. [Architecture](architecture.md): how a request travels, and where the sensitive parts sit.
3. [Creating and Maintaining Modules](modules.md): build a small feature from the database to the screen. Do it once, end to end.
4. [Database and migrations](database.md): the rules for tables, migrations and seeds.
5. [Frontend](frontend.md): how a screen is served, the component kit, and the files that are generated.
6. [Testing](testing.md): what to run before you push.

[CONVENTIONS.md](../../CONVENTIONS.md) holds the binding rules. Where it and these pages differ, it wins. When something breaks, go to [Troubleshooting](../runbooks/incident-troubleshooting.md).

## The project in one minute

The system tracks the company's projects, the hosting they run on, the credentials to reach them, their tasks and sprints, the time spent, and the invoices that bill it. It is one Node.js process: Express serves the browser's files and the API, and MySQL keeps the data.

| Part | What it is |
|---|---|
| Server | Node.js 20 or later, Express 5, CommonJS |
| Browser | Vanilla JavaScript modules, no framework and no bundler; Tailwind CSS v3, compiled and committed |
| Database | MySQL 8 or MariaDB 10.11+, plain parameterised SQL through `mysql2`, no ORM |
| Sign-in | A session in MySQL, named by an HttpOnly cookie; a 2FA code for everyone |
| Permissions | Roles hold privileges: one action on one screen |
| Secrets | AES-256-GCM, with a key kept outside the database |
| PDFs | Handlebars templates drawn by Chromium |
| Scheduled work | Cron scripts, never a timer in the app |
| Hosting | A shared cPanel account now, a VPS later |

## Where things are

| Looking for | Look in |
|---|---|
| Server start-up | `src/server.js` |
| Security headers, the CSRF check, static files, `/api/health` | `src/app.js` |
| Every setting read from `.env`, with its default | `src/config/index.js` |
| The database pool and transactions | `src/db/index.js` |
| Migrations and seeds | `src/db/migrations/`, `src/db/seeds/` |
| A feature's server code | `src/modules/<module>/` |
| How modules are found | `src/modules/index.js` |
| Sign-in and privilege checks | `src/middleware/auth.js`, `src/middleware/access.js` |
| Audit trail, dates, exports, mail, jobs, backup, encryption | `src/shared/` |
| PDF templates | `src/templates/printouts/` |
| The menu, and every page | `public/js/core/nav.js` |
| A screen | `public/js/sections/` |
| Buttons, dialogs, lists and other parts | `public/js/ui/` |
| The menu bar, search, session lock | `public/js/shell/` |
| Walkthroughs and unit tests | `tests/e2e/`, `tests/unit/` |
| CI's rule checks | `scripts/checks/` |
| The user guide's chapters | `docs/manual/` |

## Three things that surprise people

- **A screen is not an HTML file.** It is a JavaScript function named in `nav.js` ([Frontend](frontend.md#how-a-screen-is-served)).
- **A module registers itself.** A folder with a manifest is enough; there is no list to edit ([Modules](modules.md#1-how-a-module-fits-together)).
- **Nothing runs on a timer.** The host may stop the process at any moment, so scheduled work runs from cron ([Architecture](architecture.md#the-daily-jobs)).
