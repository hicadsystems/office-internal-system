# design-standard report

- Package: Design standard: the demo is the standard for the live code (owner's request of 09/12/2026)
- Branch: design-standard
- Last commit: this note is the last commit; see the branch head
- Done by: swizfcodes
- Date: 10/12/2026

## Built (against the brief, item by item)
- **1, the look**: `docs/design/tokens.css` now holds the live values, both blocks verbatim from the old `input.css`
  (light `:root`, `:root[data-theme="dark"]`), with the meter and shadow tokens it lacked. Its header says this is the
  approved look (owner, 09/12/2026) and the only place a colour is defined; no "placeholder" or teal wording is left.
  `public/assets/logo.svg` was copied over `docs/design/assets/logo.svg`. The mark's own comment said "Placeholder mark
  until D1's logo is approved"; it now says it is the approved mark, in both copies, so they stay identical.
- **2, the demo is the source**: `public/css/input.css` lost both token blocks and starts with
  `@import "../../docs/design/tokens.css";`. `docs/design/build-demo.js` compiles `input.css` as it is (no overlay,
  no temp copy). The Dockerfile's build stage copies `docs/design/tokens.css` (simulated outside Docker: the same
  `output.css` comes out). `npm run css:build` was run and `output.css` committed. `npm run design:check`
  (`scripts/checks/design.js`) fails when `input.css` lacks the import, defines a design token or anything colour-like
  (including a hex), or when `public/assets/logo.svg` or the printouts' logo differs from the design's. Its header
  says C1 runs it in CI. Negative cases were tried and fail as they should.
- **3, printouts**: `printout.css` print colours are the slate values (brand `#374151`, deep `#1f2937`, ink `#1f2328`,
  muted `#5b6169`, border `#d6d8dc`, stripe and tint from the app's subtle and muted; warn, bad, good kept). Comments
  no longer say teal. The burndown chart in `helpers.js` and the footer used teal literals; they now use the same slate
  values. The printouts' logo is the same mark. `npm run printouts:render` re-rendered all 13 samples; the invoice,
  sprint report and billing report were turned into images and looked at.
- **4, billing as tables** (demo `85-billing.js`, kit `01-kit.js`, data `00c`):
  - The kit's `listView` has the table-only mode (no `card`: the table at every width; `phone: false` hides a column
    below 760 px; `narrow: false` hides it below 1100 px). A row still opens the dialog.
  - Invoices: one summary strip (`summaryStrip`) and a table. Desktop: Invoice (monospace), Client, Issued, Due, Status,
    Total, Balance. Phone: Invoice with the client under it, Status, Total. Money right-aligned with the code.
  - The invoice dialog: `facts` rows (client, project, period, issued, due, total, paid, balance, bill-to, invoice
    e-mail), the lines table, the payments table (date, method, reference, amount), a History table (created, issued,
    e-mailed to whom, payments, voided; who and when; invented `history` data on all six invoices). The draft keeps Add
    Time, Add Fixed Line, Preview, Issue and Delete Draft.
  - Add Time: one table, a header row per person (tick, name, hours × rate, amount) with the entries under it.
  - Rates and Billing Details: a table of every client (Client, Invoice E-mail, Client Rate, Project and Person Rates,
    Changed; "Not set" where there are no details; phone: Client and Client Rate). A row opens a dialog with the bill-to
    and e-mail as facts and one rates table with its history (applies to, rate per hour, from, to, Current or Ended),
    with Edit Details (Add Details when none) and Add Rate.
- **5, documents**: `CONVENTIONS.md` (the Look and feel decision, a row in *Changes from the plan*, *Frontend*, the open
  item closed), `CLAUDE.md` (the Look bullet), `docs/waves/README.md` (*Design first*, the check list), the WP11 brief
  (the table-only list for `public/js/ui/list-view.js`, the summary strip, the redesigned pages), `docs/design/README.md`
  (the palette section, "Adopting the look" now done, the D4 billing pages, new questions 14 to 16), `components.md`
  (the table-only list, the summary strip, the layout rule, the parts used by the two billing pages), `README.md`
  (`design:check`, `layout:check`). Three "teal" comments in `public/js/ui/` (button, confirm, stat-tile) now say the
  primary colour.
- **Added after the owner's note on 10/12/2026 ("words stretching vertically does not look nice")**: the draft invoice's
  Lines table squeezed the description into a column about 4 letters wide on a phone (the footer's `colspan` over
  columns a phone hides). Fixed. To stop the whole class: the layout rule ("text never stretches vertically", in
  `CONVENTIONS.md`, `CLAUDE.md`, the waves README and `components.md`), `scripts/checks/layout-rules.js` (finds a
  word broken across lines, text in a sliver, money, pills or buttons cut off, a sideways scroll), `npm run
  layout:check` (every demo page and every record's dialog at 360, 390, 1024 and 1440 px) and `t.layoutIssues(page)`
  / `t.layoutOk(page)` in `tests/e2e/helpers.js`, which the skeleton walkthrough now runs on the real pages. The check
  also found and fixed older cases in the demo: the project Tasks tab's note squeezed beside two buttons, long card
  titles cut at 360 px (grid items without `min-w-0`), the audit entry's Before/After columns on a phone, and the
  facts label taking half of a half-width card.

## Decisions taken where the brief and the design were silent
- A phone's table cells use `px-1.5` and the invoice number and the money `text-xs`, so `NGN 4,500,000.00` is never cut
  off at 360 px; the 13 px body rule is kept for everything else.
- Between 761 and 1100 px (the rail leaves about 760 px) the Invoices table hides Client and Issued and shows the client
  under the number, as a phone does.
- History is newest first, as the audit trail and deployments are. Rates lists all six clients, including Apex Realty
  and HICAD (internal), which have no details ("Not set"). "Changed" is the latest start date among all the client's
  rates. Phone Rates shows only Client and Client Rate, as asked.
- The layout check covers 360, 390, 1024 and 1440 px. At 820 px it found a further 60 or so cases in pages this package
  does not own (Settings, Projects, Dashboard and others) caused by the 240 px rail leaving about 580 px; I left that
  width out rather than redesign the shell, and raise it here for the owner's decision (an auto-folded rail below
  about 1000 px would likely cure it).
- The git attribution lines the tooling suggests were not added, as `CLAUDE.md` rule 3 says.
- **Commit identity (owner's correction, 10/12/2026)**: commits are now authored as `swizfcodes`
  (`191121624+swizfcodes@users.noreply.github.com`), not ghosted34. The three commits first pushed as ghosted34 were
  rewritten to the new author and the branch was force-pushed (my own branch only). Owner's rule 4 in `CLAUDE.md` and
  rule 4 in `docs/waves/README.md` now name the new identity. The older reports (S0, D1 to D4) still say ghosted34:
  they record who did that work then, and were left as they are.

## Checks
- `npm run demo:build`: ok. `npm run design:check`: passed. `npm run layout:check`: passed (570 views at 360, 390,
  1024 and 1440 px).
- Every demo route (30) at 1440 and 390 px, light and dark: no sideways scroll, no script error. Every billing dialog
  (all six invoices, Add Time, Add Fixed Line, Record Payment, E-mail, Void, Remove Payment, Preview, Issue and Delete
  confirmations, New Invoice, Billing Details, Add Rate, every client's rates, the Empty, Loading and Error states and
  the Developer's not-allowed page) at 1440 and 390 px, light and dark, driven by script: no error. Screens were looked at
  at 1440, 390 and 360 px, light and dark.
- The live app on a fresh MariaDB 10.11 (`apt-get install mariadb-server`, `mysqld_safe`, `ois` database and user as
  `.env.example` says): `skeleton-walkthrough.js` 49 passed, 0 failed, 10 s (it now includes the layout rules on every
  shell page at 1440 and 390 px).
- The live sign-in and Manage Users beside the demo's (1440 light; 390 dark taken too): same colours, mark and layout;
  the demo only has more content (demo accounts, 2FA column, avatars, the Forgot password link), which later packages
  build.
- CI: not applicable yet (C1 is not merged).

## Not verified
- The Dockerfile build was not run (no Docker daemon); the build stage was simulated in a plain folder with the same
  files and gave the same `output.css`.
- The demo's own bar overflows the top bar at 1024 px (it is demo chrome, not the app); the layout rules ignore it.
- No guide pictures or handbook exist yet (G1 and K1 are not merged), so none were retaken.

## Files outside the package's own module
- `public/css/input.css`, `public/css/output.css`, `public/assets/logo.svg` (comment only), `Dockerfile`, `package.json`
  (two scripts), `public/js/ui/button.js`, `confirm.js`, `stat-tile.js` (comments only), `tests/e2e/helpers.js` and
  `skeleton-walkthrough.js` (the layout check), `README.md`, `CONVENTIONS.md`, `CLAUDE.md`, `docs/waves/*`: all as the
  owner asked, since the demo is now the source for them.

## For the next packages
- Build to the demo: where the code differs, the code is wrong. Known differences to fix when those pages are built:
  `public/js/ui/facts.js` (the demo's facts stack label over value on a phone and cap the label at 40%; the live one keeps
  two columns), the live shell has no demo bar, and WP11 adds the table-only list and `summary-strip.js` (the WP11 brief
  says how).
- Run `npm run design:check` and, after a design change, `npm run layout:check`; call `t.layoutIssues(page)` in your
  walkthrough for every page and dialog at 390 px. C1 should run both checks in CI.
- A colour changes only in `docs/design/tokens.css`, with the owner's approval; then `css:build`, `demo:build`, and
  `printouts:render` if a print colour moves.
