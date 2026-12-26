# frontend-fixes report

- Package: Frontend fixes (input types, dropdowns from the database, small polish)
- Branch: frontend-fixes
- Last commit: the commit that adds this report (see the branch head)
- Done by: swizfcodes
- Date: 26/12/2026

## Built

- **Dates**: every date field (21) is `dateInput()` in `js/ui/field.js`: typed as dd/mm/yyyy as before, or picked from the
  browser's own calendar with the button at its end. Log Deployment's **Deployed At** is `dateTimeInput()`, the same with a time.
- **Three new Static Tables**: Repo Providers, Server Providers and Registrars (migration `20261210_130001`, seed
  `011_providers.sql`). A repo's provider was a list written in the code twice; a server's provider and a domain's registrar
  were typed. The migration turns every value in use into a row, so nothing recorded is lost; two spellings that differ only
  in letter case become one. The API takes `providerId` and `registrarId`, and still answers with the names.
- **Servers import**: the Provider column is matched by code or name, as the projects import does; one that is not in Server
  Providers is a problem row.
- **Audit Trail**: Performed By is a dropdown of the people in the trail, and SYSTEM for the scheduled jobs.
- **Settings**: the time zone and the currency are dropdowns (the server sends the choices); whole numbers are number fields.
- **URLs** of environments and repos are URL fields (the right keyboard on a phone).
- **Polish**: dropdowns are 44 px high on a phone, as the other fields; a dropdown that must have a value shows no clear
  button; the task board's sprint line sits under the filters, which now fit on one row at 1440 px; a list's count is level with
  its filters; the outline of the Linked Environments buttons is no longer cut off.
- **Cleanup**: one `textArea()` and one `TEXTAREA` style in the kit instead of eight copies in two versions; one date field
  instead of a copy in each screen; the helpers left from CIRERMS that nothing called are gone (`core/lookups.js`, `core/dates.js`).

## Decisions taken where the brief and the design were silent

- **The browser's own date field is not used bare**: it shows the date in the browser's language (mm/dd/yyyy in US English).
- **Lists the code depends on stay in the code**: project roles, lifecycle, link types, sprint and invoice statuses, drill results.
- **Amounts stay text fields** with a decimal keyboard: money is never a float.
- **A server's operating system stays free text**: it holds versions.
- **A refused sign-in with a name that is no account** is found in the Audit Trail by Record, which holds the name.
- **The seeded values** are the ones the demo shows. None is a system row.

## Rule changes

- **Migrations only in your package's block** (`docs/waves/README.md`): this work has no block there, so it takes the next one, `13`,
  and the seed number `011`. Owner approved: the migration, yes (26/12/2026); the number was not discussed.
- **Only a design package changes `docs/design/`** (`CONVENTIONS.md`): three rows of `docs/design/components.md` that named removed helpers
  are corrected. The demo, the printouts and `tokens.css` are untouched. Owner approved: not asked.
- **Touch only your module's files** (`docs/waves/README.md`): the work is across the screens by its nature. Owner approved: yes,
  as the scope of the work (26/12/2026).

## Not in the demo

- The calendar button on date fields, the three Static Tables and the dropdowns that read them, the time zone and currency
  dropdowns, Performed By as a dropdown, the board's sprint line under the filters, and no clear button on a dropdown that must have
  a value. All asked for or approved by the owner (26/12/2026).

## Checks

- accounts-walkthrough: 190 passed, 0 failed, in 100 s (fresh database)
- billing-walkthrough: 150 passed, 0 failed, in 37 s (fresh database)
- dashboard-walkthrough: 167 passed, 0 failed, in 36 s (fresh database)
- guide-walkthrough: 67 passed, 0 failed, in 61 s (fresh database)
- hosting-walkthrough: 122 passed, 0 failed, in 30 s (fresh database)
- installable-walkthrough: 132 passed, 0 failed, in 35 s (fresh database)
- printouts-walkthrough: 88 passed, 0 failed, in 16 s (fresh database)
- projects-walkthrough: 171 passed, 0 failed, in 43 s (fresh database)
- search-import-walkthrough: 96 passed, 0 failed, in 38 s (fresh database)
- skeleton-walkthrough: 107 passed, 0 failed, in 63 s (fresh database)
- sprints-walkthrough: 105 passed, 0 failed, in 24 s (fresh database)
- static-tables-walkthrough: 119 passed, 0 failed, in 14 s (fresh database)
- tasks-walkthrough: 107 passed, 0 failed, in 24 s (fresh database)
- time-walkthrough: 114 passed, 0 failed, in 25 s (fresh database)
- vault-walkthrough: 129 passed, 0 failed, in 53 s (fresh database)
- vault-import-walkthrough: 138 passed, 0 failed, in 22 s (fresh database)
- Unit tests: 17 passed. The rule checks and `guide:check` pass.
- All of it on MySQL 8.0. The migration was also run up, down and up again on MySQL 8.0 and MariaDB 10.11, over a database made
  before it with awkward values (letter case, symbols only, accents, two names that give the same code): every value was kept.
- Screens looked at: New Server, New Domain, New Project, the task board, Projects, Team Time, the Audit Trail and Settings, at 1440
  and 390 px, light and dark; no layout problem and no browser error.
- The guide's 63 pictures whose screen changed are retaken, and the handbook is rebuilt.

## Not verified

- CI has not run on this branch yet.
- The calendar was not tried on a real iPhone or Android phone, only in Chromium at phone size.

## Files outside the package's own module

- The kit (`js/ui/field.js`, `classes.js`, `toolbar.js`, `index.js`), `js/core/dates.js`, `lookups.js`, `nav.js` and `css/input.css`.
- The walkthroughs that sent a provider or a registrar as text, the guide's chapters and pictures, and the handbook.

## For the next packages

- **Back up the database before migrating**: the migration drops the three text columns. `migrate:down` puts them back.
- A new date field is `dateInput()`; a dropdown of a Static Table is `selectInput()` with `optionsWithHeld()`.
