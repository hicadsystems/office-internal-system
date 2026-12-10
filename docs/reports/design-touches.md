# design-touches report

- Package: design-touches (three design touches the owner asked for on 10/12/2026)
- Branch: design-touches (from design-gaps 06089e4, with master merged in)
- Last commit: this note (the commit before it is 33350b2, "Docs: the account menu, the scroll place and the printouts' teal theme")
- Done by: swizfcodes
- Date: 10/12/2026

## Built (against the brief, page by page)

- **1. The account menu.** The demo's centred dialog is replaced by the live app's menu (`docs/design/demo/02-shell.js`
  `openAccount()`, wired in `90-boot.js`). Desktop: a popover 224 px wide (`w-56`, `p-1.5`, `rounded-card`, `shadow-pop`) above the
  account button, flipping below when there is no room; rows with muted icons, thin dividers, no red (Sign Out included),
  no heading; the first row has the focus, arrow keys move, Esc closes and returns to the button, and a choice, a click outside, a
  scroll, a resize or Tab close it; a second click on the button closes it. Phone (760 px and below): a bottom sheet titled with the
  name, "adaeze · Administrator" under it, full-height rows. The demo keeps its extra rows (Change Password, Lock Screen | Dark or
  Light Mode, User Guide, Download App | Sign Out), in the live menu's form and groups. Recorded in `docs/design/README.md`
  (*The look* and *The shell*), `CONVENTIONS.md` (*Changes from the plan*) and `components.md`: the demo holds the approved menu and is the standard again.
- **2. The side menu keeps its scroll place.** Demo: `renderRail()` redrew the whole rail with `innerHTML`, so the menu returned to the top
  on every click. It now reads the scroll place before the redraw, restores it, and scrolls only as far as needed to show the current
  item (the same rule as the live shell). Live: `public/js/shell/rail.js` already did this (I could not make it jump to the top at
  1440 or 820 px, folded or opened over the page), so I changed nothing there and added the check below to keep it that way.
- **3. Teal printouts** (as corrected by the owner on 10/12/2026: keep the CIRERMS-style structure, apply the teal properly). `printout.css`
  (palette: brand `#18756d`, deep `#0f333d`, accent `#5fd0c6`, ink `#0b1824`, stripe `#f5f7f9`, tint `#eef8f7`, note `#f5fcfc`; muted and border kept) and the
  burndown in `helpers.js` (line and dots in the brand teal); the footer partial is unchanged (plain muted text). My first attempt filled the table heads with teal;
  the owner rejected it, so the layout is back to the unfilled structure of D3. Teal now carries: the header rule (with a thin accent line under it), titles, table-head text and rule,
  headings and their accent bar, summary rules and figures, total rules, the note's edge and the invoice boxes' top edge. `tokens.css`, the app and the demo are unchanged. All 13 samples re-rendered;
  the invoice, project sheet, sprint report, timesheet and billing report were turned into images and looked at: clearly teal, still calm and white.
  Recorded in `CONVENTIONS.md`, `docs/design/README.md` and the notes in `printout.css`.

## Decisions taken where the brief and the design were silent

- **Live menu vs the demo's.** The live menu lacked nothing the demo needs: it already has a phone sheet (title, subtitle, full-height rows), so
  **I did not change the live menu at all**; only the demo moved. Its group order already fitted the three extra rows.
- **No heading on the desktop popover**, as live (the button names the person). The name and role show in the phone sheet only, as live.
- **The popover's left edge is 8 px in the demo, 10 px live.** The demo's account button spans the rail's width; the live one is inset 10 px. The
  popover follows its button in both. Making them equal needs the demo's (approved) rail foot changed; left for the owner.
- **No "phone drawer".** At 760 px and below there is no side menu (the header, bottom bar and More sheet replace it), so there is nothing to
  keep a place in; the More sheet opens at the top each time. The icon rail and the menu opened over the page (761 to 999 px) are covered.
- **Printout colours:** as the owner's clarification: the section number is brand teal (not accent), since the accent is never text; the accent sits under the header rule as a thin second line, which looks right.
  Amber, red and green words unchanged. The watermark is already in our printouts (very faint grey mark) and was kept.
- **Teal on white is 1.85:1** (accent): never used for text.

### Contrast of every pair used (WCAG ratios)

| Text / graphic | On | Ratio |
|---|---|---|
| brand `#18756d` (table heads, headings, figures, chart lines) | white / tint `#eef8f7` / stripe `#f5f7f9` | 5.52 / 5.10 / 5.14 |
| deep `#0f333d` (title, grand total) | white / tint | 13.45 / 12.43 |
| ink `#0b1824` (body) | white / tint / note `#f5fcfc` | 17.94 / 16.58 / 17.27 |
| muted `#5b6169` (labels) | white / tint / stripe | 5.9 / 5.78 / 5.82 |
| amber `#8a5a00` | white / tint / stripe | 5.93 / 5.48 / 5.52 |
| red `#9a2f2f` | white / tint / stripe | 7.44 / 6.88 / 6.93 |
| green `#2b6436` | white / tint / stripe | 7.05 / 6.51 / 6.56 |
| accent `#5fd0c6` (bars, edges, thin line: no text) | white | 1.85 |

**The grey mark beside the teal:** it reads cleanly and does not clash, but it is the one neutral element. I did not recolour it. Whether a teal mark would look better is the owner's decision.

## Checks

- `npm ci`, `npm run css:build`, `npm run demo:build`: ran clean. `npm run design:check`: passed (tokens unchanged, the mark matches).
- `npm run layout:check` (full): passed, 727 views at 360, 390, 820, 1024 and 1440 px.
- `npm run printouts:render`: 13 of 13 rendered (again after the correction).
- Skeleton walkthrough on MariaDB 10.11 (installed with apt, the `ois` database and user as `.env.example` says): **104 passed, 0 failed, in 22 s**
  (fresh database). The new section checks, at 1440, 820 folded and 820 opened: the menu keeps its scroll place on a click, near the foot, and
  on a deep link; and the account menu: rows, dividers, 224 px, above the button, focus, arrow keys, Esc returns to the button, a click
  outside closes it, and a sheet on a phone, in light and dark.
- Demo (no demo test harness exists, so a scratch Playwright script, not committed): the scroll place holds after a click mid-menu (120 stays 120) and
  at the foot (598 stays 598), and the menu opens, moves and closes as above, at 1440 and 390 px, light and dark, with no page errors.
- Screens looked at: the live and demo account menus at 1440 (light and dark) and 390 (light and dark): same width, rows, dividers,
  icons and sheet; the five printouts above (page 1).
- CI: not run from here (nothing opens a pull request); the branch is pushed.

## Not verified

- CI on the pushed branch (no pull request was opened, as the rules say).
- The guide and handbook (G1, K1) are not on this branch, so no guide pictures were retaken; the account menu's chapter, when G1 merges, should describe the popover and show a new picture.
- The sample PDFs were checked as images of page 1 of five printouts; the other eight render without error and take the same stylesheet.
- No live reproduction of the side-menu jump: see above.

## Files outside the package's own module

- `tests/e2e/skeleton-walkthrough.js`: a new section, "The side menu keeps its scroll place; the account menu", and its call in `main()`.
- `CONVENTIONS.md`, `docs/design/README.md`, `docs/design/components.md`: the decisions above.
- `docs/design/demo.html`: rebuilt with `npm run demo:build`, not by hand. `docs/design/printouts/pdf/*.pdf`: re-rendered.
- Nothing in `src/`, `public/`, `tokens.css` or `choices.js`; the dashboard (`25-dashboard.js`) is untouched.

## For the next packages

- The demo's `accountItems()` in `02-shell.js` and the live `accountItems()` in `shell/session.js` hold the same rows; change them together. G1 adds the User Guide
  row and X1 the Download App row to the live list, where the demo already has them.
- A printout's colour change belongs in `printout.css`, `helpers.js` and `partials/footer.hbs` only; new printouts use teal for fills and rules and dark teal for coloured text.
