# WP5 report

- Package: WP5 Search and imports
- Branch: search-import
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 14/12/2026

## Built (against the brief, item by item)

- **1, search** (`src/modules/search/`): `GET /api/search?q=`, 2 characters at least (422 below), MySQL `LIKE` with its own
  characters (`\ % _`) escaped, across projects (name, task prefix), clients (name), servers (name, IP or panel URL),
  environments (URL), domains (name) and repos (URL); at most 5 of each kind, an exact match first, then a match at the
  start, then by name. It returns only what the person may view: the route takes any one of the searched screens' view
  privileges (`requireAnyPrivilege`), and the service leaves out each kind the person may not view. It never reads the
  vault. A server's result names the projects that run on it (its active environments), so "what runs on this server?"
  is one search. A project travels as `projectDto`, on a project, an environment and a repo.
  **Ctrl K** (`public/js/shell/search-palette.js`): from 2 characters the palette asks the server (a short pause in
  typing, the newest answer wins) and shows the demo's two groups, Screens then Records, each record opening its record:
  a project its record, a client its dialog (`#clients?open=<id>`), a server its record, an environment its project's
  Environments and Deployments tab, a domain its dialog (`#domains?open=<id>`), a repo its project's Repos tab. A
  project's and an environment's row shows the project's avatar through the shared component (the logo when there is
  one). One character shows the demo's "Type 2 characters or more" line. The top bar's search now reads as the demo's
  ("Search projects, clients, URLs, servers, IPs").
- **2, imports** (`src/modules/imports/`; **Administration → Imports**, `#admin/imports`,
  `public/js/sections/admin-imports.js`, drawn to the demo's `viewImports`): privileges `imports.clients`,
  `imports.projects` and `imports.servers` (`add`), administrators only (no seed grants them to the Developer; a
  Developer gets 403 on every route, does not see Imports in the menu, and the page refuses a direct visit). The three
  steps as the demo's chips; the type chooser (the types the person may import); each template's columns, required or
  optional; **Download Template** (an `.xlsx`, the columns in order, the date, phone and prefix columns formatted as
  text so Excel keeps what is typed); **Choose File** (an `.xlsx` up to 5 MB); **Review**: every row read and checked,
  nothing saved; Rows Read, Ready to Import and Problem Rows; the problem rows by row, field and problem (a table on a
  desktop, cards on a phone) with **Download** (the problem rows as an `.xlsx`: the row number, the row as the file had
  it, and its problems, so it can be fixed and imported again); the ready rows; **Import N** after the demo's
  confirmation: the ready rows in **one transaction**, each with its audit row, problem rows left out; the **result**
  (imported, left out, by whom and when, the file deleted), the imported records (each a link to its record),
  **Download Problem Rows**, **Import Another File** and **Open <list>**. The problem rows, the ready rows and the
  imported records are 10 a page (see *Rule changes*). Lookups are matched by code or name (any case), the lead by
  username; one that is not found is a problem row, never a guess. The uploaded file is written to `storage/imports/`
  under a random name, read there and deleted as soon as it has been read, whatever the outcome.
- **3, documents**: README.md (*What it does*: a *Search and imports* paragraph) and CONVENTIONS.md (a new *Search and
  imports (WP5)* section).
- **Check**: `tests/e2e/search-import-walkthrough.js`, as the brief lists: search by IP, URL and name; a Developer's
  results; imports with good and bad rows (clients, projects and servers); the audit rows; plus the 403s, the refused
  files and every action on screen (see *Checks*).

## Decisions taken where the brief and the design were silent

- **No table, no seed.** Block `05` is unused: the search reads the other modules' tables, and nothing of an import is
  kept between requests.
- **The file is never kept.** The browser keeps the chosen file and sends it again (as raw bytes, `api.postBytes`) for
  the problem-rows file and for the import; each time the server writes it to `storage/imports/`, reads it and deletes
  it. The import checks every row again inside its transaction. Keeping the review on the server instead would keep the
  file's contents, which the design rules out ("The file is read once and deleted; nothing is kept").
- **The confirmed count.** Import sends the ready count the person confirmed (`?expect=N`). If the file or the records
  on file changed since the review the count differs, nothing is saved (409 `IMPORT_CHANGED`), and the page says so and
  reviews the file again. A unique key refusing a row (someone saved the same name meanwhile) gives the same answer.
- **Columns** are matched by their header (any order, letter case and spacing ignored). A column the template lacks is
  ignored, so the downloaded problem-rows file (with its Row and Problems columns) can be fixed and imported as it is. A
  missing required column refuses the whole file (422, naming the columns). Empty rows are skipped and not counted.
- **The checks are the dialogs' own** (clients.js, projects.service.js, hosting.service.js), with the design's wording,
  and three choices of my own: a value longer than its column allows is a **problem row, never cut** (the dialogs cut
  silently; an import should not change what it was given); an inactive lookup or an inactive lead is a problem row; an
  address of dotted numbers must be a real IPv4 address (the demo's `203.0.113.999` example; the dialog only refuses
  spaces). A duplicate is checked against the records on file and within the file, and the later row is the problem.
- **Dates** are `dd/mm/yyyy` typed as text, or a real Excel date cell (Excel turns typed dates into dates).
- **Projects**: every column the template marks Required is required whatever the status (the template says so; a
  Legacy stub is made with New Legacy Stub, not imported). The task prefix is upper-cased as the dialog does. A project
  imported with a completed status gets its completion date as New Project gives it. The lead becomes the project's lead
  member, as New Project does.
- **Writes** go through the owning modules' repos (`projectsRepo.insertClient`, `insertContact`, `insertProject`,
  `insertMember`; `hostingRepo.insertServer`) inside the import's one transaction, with the same audit rows the dialogs
  write (a client and its contact; a project and its lead; a server), so the Activity tab and the Audit Trail read them
  as usual. Those files are not changed.
- **The page** opens with `imports.clients` add (as the demo's menu entry); the type chooser shows each type the person
  may import, each route checks its own type's privilege.
- **Search results**: at most 5 of each kind (the demo cuts its records at 8, from in-memory data); a Legacy stub is left
  out of the project results, as every list leaves it out (`CONVENTIONS.md`, *Database*), but the environments and repos
  of any project that is not deleted are found (as the Servers page's What Runs Here). Decommissioned environments are
  found after the active ones and say "Decommissioned". An environment needs both `projects.environments` and
  `projects.list` view (it opens the project's record); a server's "runs" list needs `projects.list` view.
- **Copied from CIRERMS**: nothing new. The palette S0 copied from CIRERMS is extended; the Excel upload follows the
  brief's review-then-import pattern and was written here (CIRERMS's own upload was not consulted).

## Rule changes

- **Lists are paged on the server** (`CLAUDE.md`, "10 rows a page from the server"; `CONVENTIONS.md`, *API*): the
  review's problem rows, its ready rows and the imported records are paged **in the browser**, 10 a page with the
  shared `PAGE_SIZE` and the kit's pager, from the one answer the server gives. Why: they are not a stored list but the
  check of a file the person holds; paging them on the server would mean keeping the file's contents there between
  requests (which the brief and the design forbid) or sending the whole file again for every page. Owner approved: no.
  The commit carrying a `Rule change:` line: the commit that adds `public/js/sections/admin-imports.js`.
- **Placeholder numbers are settings** (`docs/waves/README.md`, section 2): the import file's limit, **5 MB**, which the
  design calls a placeholder, is a constant (`MAX_FILE_BYTES` in `imports.service.js`), not a setting. Why: the brief
  gives WP5 no seed file to add a setting in, the request body's limit is fixed when the route is made, and the photo
  and logo limits (2 MB) are constants the same way. Owner approved: no. The commit carrying a `Rule change:` line: the
  commit that adds `src/modules/imports/`.

## Not in the demo

- **Ctrl K, a project's and an environment's row show the project's avatar** (its logo when it has one) instead of the
  demo's icon tile. Why: the brief ("a project's result shows its logo"; "environments show the project's logo too") and
  the owner's decision that a project's logo is its avatar everywhere (10/12/2026).
- **Ctrl K with nothing typed shows only screens**; the demo also shows four sample records. Why: the server's search
  needs 2 characters (the brief), so there are no records to show before that.
- **Ctrl K, "Searching..." and "Search Failed"**: a loading line while the first records come, and an error state if
  the search fails. The demo, with its records in memory, needs neither. Why: every screen has loading and error states
  (D5: "Empty, loading and error states are the page's own").
- **Ctrl K, up to 5 records of each kind**, where the demo cuts all records at 8. Why: the server returns each kind
  separately (see *Decisions*); a server found by its IP must not be crowded out by projects.
- **Ctrl K, a decommissioned environment says "Decommissioned"** in its line. Why: a URL search also finds old
  environments, and the line should say so.
- **A client's result opens the client's dialog** (`#clients?open=<id>`, as Domains already has `?open=`); the demo's
  goes to the Clients list. Why: the brief ("each opening its record").
- **Imports: the ready rows and the imported records are paged 10 a page with the pager**; the demo shows the first 5
  ready rows and "and N more", and its result has no list of records. Why: the brief ("the review's problem rows and the
  result lists are 10 a page"). Each ready row and imported record also shows its row number in the file.
- **Imports: empty states in the review's cards** ("No Problem Rows", "No Ready Rows"), the Choose File button reading
  "Reading the File..." while the server checks the file, and a toast for a file that cannot be used (not an `.xlsx`, a
  missing column, over 5 MB). Why: the page's own empty, loading and error states (D5).
- **Imports: when the records changed between the review and the import**, a toast and a fresh review. Why: see
  *Decisions*, the confirmed count.

## Checks

On this machine (MySQL 8.0.46, Chrome, Playwright 1.65.2), each walkthrough on a fresh database (`npm run migrate:fresh`
before each), as CI runs them:

- `search-import-walkthrough.js`: 95 passed, 0 failed, in 15 s
- `accounts-walkthrough.js`: 178 passed, 0 failed, in 81 s
- `hosting-walkthrough.js`: 119 passed, 0 failed, in 30 s
- `printouts-walkthrough.js`: 80 passed, 0 failed, in 16 s
- `projects-walkthrough.js`: 170 passed, 0 failed, in 34 s
- `skeleton-walkthrough.js`: 104 passed, 0 failed, in 26 s
- `static-tables-walkthrough.js`: 111 passed, 0 failed, in 12 s
- `npm run checks`: all 6 checks passed (colours, `choices.js`, files, commit messages, secrets, design).
- CI: not yet run on the pushed branch (see *Not verified*).
- Screens looked at: Imports (choose, review, result) and Ctrl K (by IP, by name and URL) at 1440 px light and dark and
  at 390 px light; the walkthrough also checks Imports, its review, its confirmation and Ctrl K at 390 px dark. No
  sideways scroll, no layout-rule problem and no browser error at any of them.

## Not verified

- CI on the branch's last push: the owner commits and pushes.
- The host's MariaDB (tested on MySQL 8 only); real devices (Playwright's desktop and phone viewports only).
- The user guide and the handbook: not merged yet (G1, K1), so no chapter or picture to update.

## Files outside the package's own module

- `public/js/shell/search-palette.js`: the records from the server (its header already named WP5 as the package that
  adds them).
- `public/js/core/nav.js`: the Imports module in Administration (after Audit Trail, as the demo) and its page.
- `public/js/core/api.js` (a shared component): `api.postBytes` (a file's bytes as a POST body) and an optional
  `{ method, bytes }` for `fetchBlob` and `downloadFile`, so a file can be posted and a file downloaded in answer (the
  problem rows). Existing calls are unchanged.
- `public/app.html`: the top bar's search label, now the demo's.
- `public/js/sections/clients.js` (WP3's screen): `?open=<id>` opens that client's dialog, as `domains.js` already does,
  for Ctrl K. Two lines and the header comment.
- `scripts/build-icons.js` and `public/assets/icons.svg`: `file-up` and `file-check` (Choose File, Import).
- `public/css/output.css`: rebuilt (`npm run css:build`).
- `README.md` and `CONVENTIONS.md`: WP5's own paragraph and section.

## For the next packages

- **WP8 (tasks join Ctrl K)**: add a kind to `KINDS` in `src/modules/search/search.service.js` (its privilege, its query
  in `search.repo.js`, its result) and its row to `recordItem` in `search-palette.js`; add its screen to `SCREENS` (and
  `RECORD_SCREENS` in the palette) so a person who may view only tasks can still search.
- **WP7 (Import Passwords)**: `imports.secrets` is not built here. The same pattern fits (raw bytes, written to
  `storage/imports/`, read once, deleted, checked again at import), but a secret's file must never reach the problem-rows
  file, the review's answer or a log: build it in the vault module, not as a fourth type here.
- **WP12 (exports)**: `src/shared/excel.js` is unchanged; `api.downloadFile(url, name, { method: 'POST', bytes })` posts a
  body if an export ever needs one.
- **A setting for the import limit**, if the owner wants one: `MAX_FILE_BYTES` in `imports.service.js` (see *Rule
  changes*).
