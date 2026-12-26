# Audit fixes report

- Package: Audit fixes (after D6, the last package)
- Branch: audit-fixes
- Last commit: the commit that adds this report (see the branch head)
- Done by: swizfcodes
- Date: 26/12/2026

## Built
- **CI, `search-import-walkthrough`** ("lead1 signs in"): `index.html`'s form was drawn again once the page's two checks answered,
  and what had been typed was lost. The page's script now takes the form over at once and keeps what was typed. Until it runs the
  button is disabled and the fields have no names, so the browser itself never sends the form.
- **CI, `hosting-walkthrough`** (New Server): a dialog put the cursor in its first field a moment after opening, even when the
  person was already typing in another. It now moves the cursor only from outside the dialog.
- **Accounts and roles**: only a full-access role makes an administrator, or edits, resets, deactivates or reactivates one's account
  (403 `ADMINISTRATORS_ONLY`); no one gives a role a privilege their own role does not hold (403 `BEYOND_OWN_ROLE`). Manage Users
  offers neither.
- **Environment types**: a system row's Production flag is fixed, as its code is (409 `SYSTEM_ROW`): Live stays a production type.
- **Limits that survive a restart**: reveals an hour, and refused sign-ins by address, are counted from the audit trail.
- **The account button's initials** are readable in light mode (desktop and phone), as the demo draws them.
- **Tables** fit from 1000 px up (Projects, Works Done, Servers, Tasks, Roles): a text column with `shrink` gives way. Invoices drops
  its Client and Issued columns below 1200 px (it was 1100 px).
- **Deleting a client with rates or invoices** says why (409 `CLIENT_HAS_BILLING`).
- **Two printouts at once after a start** share one unpacking of the browser.
- **Documents**: the README's status, the package tables in `docs/PLAN.md` and `docs/waves/README.md` (with D6), `CONVENTIONS.md`,
  `docs/development/architecture.md`, the troubleshooting runbook, the handbook, and the guide's stale pictures.

## Decisions taken where the brief and the design were silent
- **Unlock and the photo** of an administrator's account stay open to anyone with Manage Users' edit: neither gives access.
- **An own environment type** marked Production can still be unmarked by an administrator; only the system row is fixed.
- **No migration**: the limits read the audit trail, which has the indexes they need.

## Rule changes
- `docs/waves/README.md` (*Touch only your module's files*): this branch changes several modules, the shared kit (`dialog.js`,
  `list-view.js`) and five walkthroughs. Why: the faults are in them. No check was removed. Owner approved: yes, 26/12/2026 (the
  owner asked for the audit's fixes). The commits carrying a `Rule change:` line: each that changes code.

## Not in the demo
- **The two refusals** in Manage Users and Manage Roles, and the messages they show. Why: the audit.

## Checks
- All 16 walkthroughs, each on a fresh database, none failed: accounts 190; billing 150; dashboard 167; guide 67; hosting 119;
  installable 132; printouts 80; projects 171; search-import 95; skeleton 107; sprints 105; static-tables 113; tasks 107; time 114;
  vault 129; vault-import 138. The longest took 72 s.
- Both CI failures were made to happen on a slowed machine first. After the fix New Server saved 70 times out of 70.
- Unit tests: 17 passed. `npm run checks`: all six passed. `npm run guide:check` passed.
- The layout rules on 26 pages at 1000 to 1280 px.

## Not verified
- CI on the branch's last push: it runs on the push.
- MariaDB, real phones, Safari and Firefox.
- The printouts' failure after a start (`spawn ETXTBSY`, G1's report) could not be made to happen here, before or after the change.
- `exceljs` still brings packages with known warnings (`npm audit`); its own update would be needed.

## Files outside the package's own module
- See *Rule changes*.

## For the next packages
- A dialog's `initialFocus` is only where the cursor starts. A list's text columns take `shrink: true`; pills and amounts never do.
