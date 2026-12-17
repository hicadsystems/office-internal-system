# WP7 report

- Package: WP7 Vault operations: password import, restore drill, key custody, VPS runbook
- Branch: vault-ops
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 17/12/2026

**The first restore drill: 17/12/2026**, on the development and test machine, against a backup of the demo database made
by WP2's script: **Passed** (the schema, the canary read with the key, one photo and one logo). The live system is not
installed yet (`docs/runbooks/hosting.md`), so the first drill on it is still due, before any real secret goes into the
vault (`docs/runbooks/restore-drill.md`, *Drills done*).

## Built (against the brief, item by item)

1. **One-time password import** (`imports.secrets` add; **Vault → Import Passwords**, `#vault/import`; D5's four steps):
   - **Template and File**: the four templates (VPS, cPanel, Database, Generic) as tiles, each with its columns (Label,
     Scope, the template's fields, the password marked Secret, Notes); **Download Template** gives one `.xlsx` per type
     (scope by project, environment, server name or Company), every cell formatted as text so a leading zero stays.
   - **Map the Columns**: each column of the file to Label, Scope, a template field, Notes or Ignore; the matching names
     are chosen for you (System, Where, Login, Pwd, Comments and the like). A required field with no column, or two
     columns for one target, is refused.
   - **Preview**: Rows Read, Ready to Import, Problem Rows; every row with its label, scope and masked values; the problem
     rows by row and the file's column (an unknown scope, an empty label, an empty password or field, a label already in
     that scope on file or earlier in the file), **10 a page**. Never a value.
   - **Import and Close**: after a confirmation, the ready rows in **one transaction**, each encrypted with the current
     key version and audited as Add Secret's `INSERT` (marked `source: Import Passwords`, never a value); a ready count
     that changed since the preview saves nothing (409 `IMPORT_CHANGED`). Then the **closing checklist**: change each
     imported password (by label and scope), delete the spreadsheet, delete the chat and e-mail copies; it ticks and
     counts.
   - **The file is read in memory** (exceljs from the request's bytes) and never written anywhere: not `storage/imports/`,
     not a temporary file. The walkthrough proves nothing is left in `storage/`.
2. **Restore drill**: `scripts/vault/restore-drill.js` and `docs/runbooks/restore-drill.md`.
   - `--make-canary`, once on the live system: a company Generic secret `Restore drill canary <12 hex>`, its value random
     and not a credential, its label carrying the start of the value's SHA-256.
   - On a clean machine: restores a backup made by WP2's script into an empty database and folder, then checks the
     schema (every migration of the release), **the canary** (decrypted with the key, `--key-file` a custodian's copy, and
     matching its label), and **every profile photo and project logo** the records name (present, and decoded as the app
     decodes an upload). PASSED, PARTLY or FAILED, and a line for Record Drill's notes. The key and `.env` are never in
     the backup, as before. The runbook adds signing in to the restored copy and looking at a photo and a logo.
   - **Vault → Restore Drill and Keys** (`vault.operations`): the drill history, newest first, **10 a page**; **Record
     Drill** (date not in the future, an active administrator, Passed, Partly or Failed, notes "never a password or a
     key"); the banner (amber when none is recorded or the last is older than `vault.drill_days`, green with the next due
     day); the key custodians (names and dates) with **Record a Check**, **Name Custodian** and **Change** (owner,
     17/12/2026: designed in the demo first, then built), and a warning on a holder who is no longer an active
     administrator.
   - **The daily job reminds the administrators**: `vault.drill-reminder` e-mails the active administrators when a drill
     is due (on Mondays; see *Decisions*).
3. **Key custody**: `docs/runbooks/key-custody.md`: what is kept (the vault key file and `BACKUP_KEY`), the two custodians
   (to be named by the owner; recorded on the page, or with `npm run vault:custodian` on a first install), where a copy is kept, how one is made and checked,
   and what to do when one is lost, a custodian leaves, or every copy is gone.
4. **The VPS migration runbook**: `docs/runbooks/vps-migration.md`: move the code and the database (the last backup,
   restored), a **new master key** on the new host (`rotate-key.js --new-key`, the old versions removed, the copies
   renewed), new database passwords, session secret and backup key, then **changing the most sensitive credentials**
   (company secrets, production, then the rest), and **the audit table restricted at database level** (the app's user
   gets `SELECT, INSERT` on `audit_trail`; migrations run as a separate user). Closing the old host.
5. **`README.md`**: the operations described, the three runbooks linked, the two new commands. `CONVENTIONS.md`: *The
   vault*, "As built (WP7)".

## Decisions taken where the brief and the design were silent

- **Where the import's code lives**: the privilege `imports.secrets` is declared with the other imports
  (`imports.module.js`, as D5's catalogue groups it), and its routes and rules are the vault's (`/api/vault/import`,
  `vault.import.js`), because they encrypt and place secrets (WP5's module note says "importing passwords is the
  vault's").
- **How the file and the map travel**: the file is the request's raw bytes, as WP5's imports send it (the app's JSON
  body limit is 1 MB). The column map goes in the query string as **column numbers and target codes only**
  (`map=1:label;2:scope;7:field.password`): never a header, never a value.
- **A secret is checked and placed as Add Secret does it**: `vault.templates.buildPayload` checks the values;
  `vault.access.canAddAt` is asked for every row (and again when it is written, in `vault.service.insertImported`).
- **A password or a Generic value is taken exactly as typed** (not trimmed): a trailing space in a password is part of
  it. Labels, scopes and the other fields are trimmed.
- **A duplicate** is a label already used by a secret (not wiped) **in the same scope**, any letter case, on file or
  earlier in the file. WP6's Add Secret does not refuse that, but D5's preview lists it as a problem.
- **Scope names**: a server, a project, `Project · Environment` (the environment's type, by name or code) or Company, any
  letter case; **a slash works too** (`Project / Environment`), because the middle dot is hard to type in Excel. A name
  that matches two places (a project and a server of the same name) is a problem row, never a guess. The screen's text
  is the demo's.
- **Generic files**: each mapped value column is a key, named by its header (characters other than letters, digits,
  `_ . -` become `_`); a row whose value columns are all empty is a problem row. Generic's template file has one
  example column, `API_KEY`.
- **Limits**: 5 MB a file (as WP5), at most 50 columns and 2,000 rows (a one-time move; a larger file is refused with a
  message to split it).
- **An imported secret's last rotation is the day it is imported**, as for Add Secret (the column is required). The
  closing checklist is where the change is asked for.
- **Naming and changing custodians**: the demo showed no way to, so the first build used a script only. The owner asked
  for it on the page (17/12/2026); see *Design change* below. A custodian is an active administrator, the two copies are
  held by two different people, and a new holder's last check starts again at Never. "No longer an active
  administrator" means deactivated, or moved to a role without full access. The script stays, for a first install
  before anyone can sign in.
- **When the reminder is sent**: on **Mondays** while a drill is due, so a due drill is not lost among daily e-mails and
  no state has to be kept for it (the daily job's `job_runs` row stops a second run the same day). "Today" is the daily
  job's own (UTC, as `scripts/cron/daily.js`).
- **"A restored photo and logo display"**: the script checks every photo and logo the restored records name is there
  and decodes with the same image code that accepts an upload (`processSquare`); the runbook adds signing in to the
  restored copy and looking at them. Starting the app inside the script was left out: the app's storage folder is fixed
  to the checkout, which a clean machine's checkout already is.
- **The canary** is an ordinary company secret, so it shows in Company Secrets and is rotated by `rotate-key.js` with the
  rest. Its value is random and not a credential; nobody needs to reveal it.
- **Who may be Done By**: the active administrators (Record Drill starts on the person recording it).
- **The first drill's date** is the development machine's, as the live system is not installed; this is said plainly in
  the runbook and at the top of this report.

## Design change (owner, 17/12/2026)

The owner asked for key custodians to be named and changed on Restore Drill and Keys, since the people holding the
copies change with Users. Following `CLAUDE.md` ("a design change goes into `docs/design` first and the owner approves
it, then it is built"): `docs/design/demo/55-vault-ops.js` gained **Name Custodian** (the card's action while a copy has
no holder, and the empty state's), **Change** on each row, the Name or Change Custodian dialog (copy, administrator,
holds it since) and the row's warning; `docs/design/demo.html` rebuilt (`npm run demo:build`, `layout:check` passed on
727 views); `docs/design/README.md`, *Vault operations (WP7)*, records it. Then the page was built to it
(`POST /api/vault/custodians`).

## Rule changes

- **Lists are paged on the server** (`CLAUDE.md`, "10 rows a page from the server"): the preview's rows, its problem rows
  and the closing checklist are paged **in the browser**, 10 a page with the shared `PAGE_SIZE` and the kit's pager,
  from the one answer the server gives. Why: they are the check of a file the person holds, not a stored list; paging
  them on the server would mean keeping the file's contents there between requests (the brief forbids keeping it) or
  sending the whole file again for every page. The same as WP5 did for its review. The drill history is paged on the
  server. Owner approved: no. The commit carrying a `Rule change:` line: the commit that adds
  `public/js/sections/vault-ops.js`.
- **Placeholder numbers are settings** (`docs/waves/README.md`, section 2): the import's limits (5 MB, 50 columns, 2,000
  rows) are constants in `vault.import.js`, not settings. Why: the package has no seed ("Seed: none"), the request
  body's limit is fixed when the route is made, and WP5's 5 MB is a constant the same way. Owner approved: no. The commit
  carrying a `Rule change:` line: the commit that adds `src/modules/vault/vault.import.js`.

## Not in the demo

- **Pagers** under the preview's rows, the problem rows, the closing checklist and the drill history. Why: 10 rows a page
  everywhere (owner, 10/12/2026).
- **Done By in the drill history drawn with the shared avatar** (the demo prints the name only). Why: a person is drawn
  with the avatar everywhere (owner, 10/12/2026).
- **The drill reminder e-mail**: D5 designs no such message (`demo/88-emails.js`); it follows the renewal reminder's
  layout. Why: the brief ("the daily job reminds the administrators") and the demo's own banner say it is sent.
- **Busy labels** on Choose File ("Reading the File...") and Preview ("Checking..."), and the page's loading and error
  states. Why: every screen has them (D5: "Empty, loading and error states are the page's own"), as WP5's imports.

## Checks

Each on a fresh database (`npm run migrate:fresh`), the app started as CI starts it:

- `vault-import-walkthrough.js` (new): 139 passed, 0 failed, in 17 s
- `skeleton`: 104 passed; `accounts`: 178; `static-tables`: 111; `printouts`: 88; `projects`: 170; `hosting`: 119;
  `search-import`: 95; `vault`: 129. 0 failed in each
- `tests/unit/`: 12 passed, 0 failed
- `npm run layout:check` on the rebuilt demo: passed (727 views at 360, 390, 820, 1024 and 1440 px)
- Rule checks (`npm run checks`): colours, `choices.js`, files, design passed; the secrets scan passed on the branch's
  added lines (2,977)
- **The VPS runbook's audit restriction**, tried on MySQL 8: with the grants in step 7, the app's user is refused UPDATE
  and DELETE on `audit_trail`, while the app starts, writes its audit rows and the nightly backup runs
- CI: not run yet (the branch had not been pushed when this was written)
- Screens looked at: Import Passwords (each step) and Restore Drill and Keys, at 1440 and 390 px, light and dark; the
  walkthrough checks the layout rules, no sideways scroll and no browser errors on both pages at both widths and themes,
  and on every step of the import, Record Drill and Record a Check at 1440 px light

## Not verified

- CI on the branch's last push: to be checked after the push.
- `commits.js`: the commit messages are written by whoever commits.
- A drill on the live system: it is not installed (see the top of this report).
- The VPS runbook as a whole on a real VPS (only its database steps were tried), and the key-custody steps with real
  drives.
- Real devices.

## Files outside the package's own module

- `src/modules/imports/imports.module.js`: the `imports.secrets` privilege (one line), grouped with the other imports.
- `src/modules/vault/vault.service.js`: `insertImported` (writes an imported secret exactly as Add Secret does).
  `vault.module.js` and `vault.routes.js`: `vault.operations` and the new routes.
- `public/js/core/nav.js`: the Vault's two new tabs and pages.
- `scripts/build-icons.js`, `public/assets/icons.svg`: four icons (`columns-3`, `file-lock-2`, `database-backup`,
  `circle-x`). `public/css/output.css` rebuilt.
- `package.json`: the scripts `vault:custodian` and `vault:restore-drill` (no new dependency).
- `README.md`, `CONVENTIONS.md`: the operations, the runbooks, the commands.
- `docs/design/demo/55-vault-ops.js`, `docs/design/demo.html`, `docs/design/README.md`: the custodian design change the
  owner asked for (17/12/2026).
- Copied: the steps, the stat strip and the browser-paged lists from WP5's `admin-imports.js`; the e-mail layout from
  `hosting.jobs.js`. Nothing from CIRERMS.

## For the next packages

- **The owner**: name the two key custodians (then record them on Restore Drill and Keys, and fill in the table in
  `key-custody.md`); decide the interim vault policy (plan, section 10) before importing the highest-impact passwords;
  do the first live drill before real secrets go in.
- **WP12 (Dashboard)**: the Last Restore Drill tile reads `GET /api/vault/operations` (`lastDrill`, `ageDays`, `overdue`,
  `nextDueOn`; `vault.operations` view) and links to `#vault/operations`.
- **X1 (the installable app)**: `/api/vault/import` and `/api/vault/operations` are `/api/` and never cached.
- **G1/G2 (the guide)**: pictures of Import Passwords show masked values only; use invented files.
- **Everyone**: an imported secret is written only through `vault.service.insertImported`; never write `secrets` around
  it.
