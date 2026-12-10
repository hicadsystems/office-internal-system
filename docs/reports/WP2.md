# WP2 report

- Package: WP2 Static Tables, settings and backups
- Branch: static-tables
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 10/12/2026

## Built (against the brief, item by item)

- **1, the lookup tables**: nine `ref_` tables in one migration (`20261210_020001_create_lookup_tables.sql`):
  `ref_project_status` (category planned, active, on_hold, completed, cancelled, legacy), `ref_task_status` (todo,
  in_progress, done), `ref_environment_type` (`is_production`), `ref_tech_stack` (frontend, backend, database,
  hosting), `ref_project_type`, `ref_engagement_type`, `ref_deployment_status`, `ref_task_type`, `ref_task_priority`.
  Each has `code` (unique), `name` (unique), `color`, `sort_order`, `is_active`, `is_system` and the standard
  `created_*`/`updated_*` columns with their foreign keys. They run in S0's Static Tables engine (`tables.config.js`),
  one page and one privilege (`tables.<slug>`) each, in the demo's order. The screen is rebuilt to the demo: the name
  as a pill in the row's colour with a lock on a system row, the code, the category or the Production flag, the
  status; a row opens its dialog (a sheet on a phone) with Name, Code, the category or the Production switch, Sort
  Order, the **colour picked from six swatches** (the token names, never typed; the server refuses anything else) and
  Active. A code is capital letters, digits and `_` (lower case is raised). `/api/lookups` now carries all nine lists
  (with each status's category and each environment type's `is_production`) for later packages' dropdowns.
- **2, system rows**: a row with `is_system = 1` cannot be deleted, and its code and category cannot change: both are
  refused with **409 `SYSTEM_ROW`** (its name, colour, order and status may change). The dialog says so, locks the code
  and category and has no Delete. `is_system` is never set or cleared through the API. Seeded as system rows: one
  project status per category (Legacy included), one task status per category, **Live** (`is_production = 1`) and
  **Staging**, and (as the demo marks them) Succeeded and Failed deployments and the Normal priority.
- **3, seeds**: `003_lookups.sql` (`INSERT IGNORE` on each code): the demo's rows, with the brief's tech stack
  (Laravel, React, Node.js, MySQL, cPanel among them) and engagement types (New, Improvement, Migration, Maintenance).
  No Static Tables privilege is granted to the Developer role.
- **4, settings**: the Settings page shows every group; WP2 adds the **System** group (`system.time_zone`, placeholder
  `Africa/Lagos`) and `vault.drill_days` (90, D5) in the **Vault** group. A time zone is the first text setting: the
  group list takes a unit `zone`, the server checks the name against the zones Node knows (422 otherwise), and the Edit
  dialog takes it as text. Changes are audited as before.
- **5, the nightly backup**: `scripts/cron/backup.js` (`npm run cron:backup`) runs `mysqldump` (password in a temporary
  owner-only options file, never on the command line), puts the dump, `storage/photos/` and `storage/logos/` (each
  skipped while it does not exist) and a `manifest.json` into one tar, gzips it and encrypts it with AES-256-GCM under
  `BACKUP_KEY` into `BACKUP_DIR` as `ois-backup-<UTC time>.tar.gz.enc` (owner-only), then removes the backups older than
  `BACKUP_KEEP_DAYS` (14). Only those entries are ever added: never `.env`, a key file, other backups, `mail/` or
  `imports/`. The encryption is in `src/shared/crypto/aes-gcm.js` (`backupCipher`, `backupDecipher`), which **refuses a
  `BACKUP_KEY` equal to a vault key**. A failure prints why, e-mails the active administrators (the reason only) and
  exits 1. **Restoring**: `npm run backup:restore -- <file> --check` decrypts and checks a backup and changes nothing;
  without `--check` it loads it into an **empty** database (`--database`, refused if it has tables unless `--force`) and
  puts the photos and logos back (`--storage`). A changed byte or a wrong key is refused before anything is written.
  `docs/runbooks/database-recovery.md`: what a backup holds, the two keys, setting it up, copying backups off the server
  by hand (weekly) until the owner decides where, the restore step by step, and the restore drill.
- **6, page size 10**: `tables.service.js` `PAGE_SIZE = 10`, and the comments in `tables.routes.js` and
  `static-table.js`. Print List (P1) is not paged.
- **7, docs**: `README.md` (the Static Tables, the backup variables and commands), `CONVENTIONS.md` (lookup tables and
  system rows, Static Tables, Settings, Backups, the folder layout), `.env.example` (`BACKUP_KEY` and how to make one,
  `MYSQLDUMP_PATH`, `MYSQL_PATH`), `docs/runbooks/deployment.md` (`BACKUP_KEY` in the variables, the backup's cron line,
  the backup before a deployment, and **step 10**: see below).
- **Also asked for this package**: `docs/runbooks/deployment.md` step 10 (due in WP1): the first administrator signs in
  with the one-time password, chooses a password, sets up 2FA (scans the QR code, keeps the ten recovery codes offline),
  then adds a second administrator who enrols too; a check first that the server's clock is synced, because 2FA codes
  are accepted only 30 seconds either side of the server's time. Docs only.

## Decisions taken where the brief and the design were silent

- **Environment types**: the brief names "the Live and Staging environment types (Live with `is_production = 1`)"; the
  demo draws Production (code `PROD`), Staging and Development with only Production as a system row. I followed the
  brief: `LIVE` "Live" (system, production), `STAGING` "Staging" (system), `DEV` "Development". Rename freely; the codes
  are what later packages use.
- **Engagement types**: the brief's examples (New, Improvement, Migration, Maintenance), not the demo's (Fixed Price,
  Retainer, Time and Materials, Internal).
- **More system rows than the brief lists**: the demo also locks Succeeded and Failed (deployments) and Normal
  (priority). Locking more is the conservative side, so they are system rows too.
- **A system row may still be made inactive, and Live's Production flag may still be changed**: the brief and the demo
  fix only the code and category. The owner may want Live's `is_production` fixed too (the vault's access rules read
  it); that is a one-word change (`fixed: true` on the column) if asked.
- **`vault.drill_days`** is seeded here: the brief lists it under "Read first", and WP7 (which shows the warning) has no
  seed. WP6 adds the vault's other settings to the same group.
- **The archive format** is a plain tar written by a small module of our own (`src/shared/backup/tar.js`), so no npm
  package was added and a decrypted backup opens with any `tar`. Checked: a written archive lists and extracts with GNU
  tar byte for byte.
- **A restore never deletes**: it refuses a database that has tables (unless `--force`) and only adds or replaces photo
  and logo files by name, so a restore into the wrong place cannot wipe anything.
- **Retention** goes by the time in a backup's own file name, so a copied or touched file is aged correctly; a partial
  file left by a crash is removed after a day.
- **Names are unique table-wide** (a technology's name too, not only within its category), and a code is at most 30
  characters: the demo's hint ("Capital letters, digits and _") is enforced on the server.
- **Sort Order** may be left empty: a new row goes last, an edited row keeps its place.
- The engine now also records `updated_by` on an edit (S0's engine left it empty).

## Rule changes

**Rule changes: none.**

## Not in the demo

- **10 rows a page** on every Static Table (the demo draws 25). Why: the owner's decision, 10/12/2026, and brief item 6.
- **The System settings group** (`system.time_zone`): the demo's Settings has no System card. Why: brief item 4 asks for
  `system.time_zone` on the Settings page (the printouts' footer reads it).
- **The Vault settings card shows only the drill age** for now (the demo also shows WP6's three vault settings). Why:
  those are WP6's seed; they appear when it is merged.
- **No Print List button** on the Static Tables yet (the demo draws one). Why: Print List is P1's (wave 1, P1 item 4).
- **The "In use" note** in a row's dialog (where the row is used, and that it cannot be deleted): kept from S0's
  engine; the demo has no in-use row to show. Why: brief item 2 and CONVENTIONS *Access, audit and modules* (a row in
  use is refused and made inactive instead).
- **An empty Sort Order on Add** ("Empty puts it last") where the demo pre-fills the next multiple of 10. Why: the screen
  does not hold every row to work that out; the server puts the row last.
- **Seed values that differ from the demo's**: the environment types (Live, not Production) and the engagement types.
  Why: brief items 2 and 3 (see *Decisions*).

## Checks

- `tests/e2e/static-tables-walkthrough.js`: **111 passed, 0 failed**, in 6 to 30 s (fresh database; run five times in a
  row). It covers paging at 10, add, edit, recolour, reorder, deactivate, delete, the colour and code refusals,
  duplicates, the in-use refusal (through a foreign key made for the test), the system-row refusals, the 403s, the
  settings, the audit rows, the screens at 1440 and 390 px, light and dark, an add through the dialog with a swatch,
  and the backup: made, holding the test photo and logo and nothing else, no key, password or session secret inside,
  refused when changed or opened with another key, refused (and the administrators e-mailed) when `BACKUP_KEY` is the
  vault key, and restored into an empty database with the photo and logo byte for byte.
- Every existing walkthrough, fresh database, **MariaDB 10.11**: `skeleton` 104 passed, 0 failed, 38 s; `accounts` 178
  passed, 0 failed, 93 s; `static-tables` 111 passed, 0 failed.
- The same on **MySQL 8.0.46**, with the app's user limited to its own database (as the development MySQL container) and
  MySQL's own `mysqldump` and `mysql`: `skeleton` 104 / 0, 20 s; `accounts` 178 / 0, 62 s; `static-tables` 111 / 0, 7 s.
- `npm run design:check` and `npm run layout:check` pass (727 views).
- CI: not run from here (the branch is pushed by the owner's machine); to be confirmed green on the pushed head.
- Screens looked at: every Static Table's list, a system row's dialog, the Add dialog with the Production switch, and
  Settings, at 1440 and 390 px, light and dark.

## Not verified

- **On the cPanel host**: that `mysqldump` and `mysql` run from the app's environment and that the database user may
  dump without the PROCESS privilege (the dump uses `--no-tablespaces --single-transaction --skip-lock-tables` for
  that). Step 3 of *Setting it up* in `database-recovery.md` checks it on the first install.
- **The walkthrough's restore needs a user that may create a database.** In the development MySQL container the app's user
  may not, so the walkthrough reads `DB_ADMIN_USER` and `DB_ADMIN_PASSWORD` (`root` and `rootpw` there). C1's CI job will
  need those two variables, and `mysqldump` and `mysql` (or `mariadb-dump` and `mariadb`) on its runner.
- MySQL 8's default `caching_sha2_password` needs TLS or a key for `mysql2` to connect; my local MySQL 8 user used
  `mysql_native_password`. That is how the database user is made, not WP2's code, but CI may meet it.

## Files outside the package's own module

- `src/shared/crypto/aes-gcm.js`: two functions added (`backupCipher`, `backupDecipher`) so that all AES-256-GCM stays in
  the one file the rules name; they take `BACKUP_KEY` and refuse a vault key. `encrypt` and `decrypt` are unchanged.
- `public/js/ui/field.js`: `toggleInput` added (the demo kit's switch, used for Active and Production); nothing else
  changed.
- `public/js/ui/pill.js`: the `brand` and `muted` tones added (the demo kit's; a lookup row's colour may be either).
- `scripts/build-icons.js` and `public/assets/icons.svg`: `palette` and `shield` added (the swatches, the Production
  pill).
- `public/js/core/nav.js`: the nine tables in `TABLES`, and the Static Tables pages' subtitle as the demo's.
- `src/modules/lookups/lookups.repo.js`: the nine lists named (S0 left it empty for WP2).
- `src/modules/settings/`: the `zone` unit (WP2's own Settings item).
- `public/css/output.css`: rebuilt.
- `docs/design/components.md` is **not** changed (the design folder is frozen): the owner may want `toggleInput` and the
  two pill tones written into it.

## For the next packages

- **A link to a lookup** is a foreign key to the `ref_` table's `id`; the in-use check reads foreign keys, so declare
  one. Pick a row by its `code` (or a status by its category), never by its name or id: `LIVE`, `STAGING`, the status
  categories, `OK` and `FAILED` (deployments), `NORMAL` (priorities) are system rows and will always be there.
- **Dropdowns** come from `getLookups()` (`public/js/core/lookups.js`): `projectStatuses`, `projectTypes`,
  `engagementTypes`, `environmentTypes` (with `is_production`), `deploymentStatuses`, `techStack`, `taskStatuses`,
  `taskTypes`, `taskPriorities`, each `{ id, code, name, color }` (plus `category` where there is one), and
  `inactive.<key>` for a record that holds an inactive row (`optionsWithHeld`). Draw a value with
  `pill(row.name, row.color)`.
- **A new lookup table** (WP11's `ref_payment_method`): its migration in your block, one `lookup(...)` line in
  `tables.config.js`, one line in `public/js/core/nav.js` `TABLES`, one in `lookups.repo.js`, and its seed rows.
- **A new setting**: its seed row (`INSERT IGNORE`) and an entry in `settings.groups.js` (`item(...)`, or `zoneItem` for a
  time zone). Read it with `settings.number(key)` or `settings.get(key)`.
- **Backups**: a package that stores files the system needs back after a disaster (as photos and logos) adds its folder
  to `FOLDERS` in `src/shared/backup/index.js` and to `database-recovery.md`. P1 reads `system.time_zone` for the footer.
