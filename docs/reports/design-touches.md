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
- **3. Teal printouts.** `printout.css` (variables and the band, rules, summary strip, notes, totals), the burndown chart in `helpers.js` and
  `partials/footer.hbs` take the teal theme; `tokens.css`, the app and the demo are unchanged. All 13 samples re-rendered
  (`npm run printouts:render`); invoice, project sheet, sprint report and billing report were turned into images and looked at.
  Recorded in `CONVENTIONS.md` (*Look and feel* and *Changes from the plan*), `docs/design/README.md` (*The teal theme*, house style) and the notes in `printout.css`.

## Decisions taken where the brief and the design were silent

- **Live menu vs the demo's.** The live menu lacked nothing the demo needs: it already has a phone sheet (title, subtitle, full-height rows), so
  **I did not change the live menu at all**; only the demo moved. Its group order already fitted the three extra rows.
- **No heading on the desktop popover**, as live (the button names the person). The name and role show in the phone sheet only, as live.
- **The popover's left edge is 8 px in the demo, 10 px live.** The demo's account button spans the rail's width; the live one is inset 10 px. The
  popover follows its button in both. Making them equal needs the demo's (approved) rail foot changed; left for the owner.
- **No "phone drawer".** At 760 px and below there is no side menu (the header, bottom bar and More sheet replace it), so there is nothing to
  keep a place in; the More sheet opens at the top each time. The icon rail and the menu opened over the page (761 to 999 px) are covered.
- **Printout colours:** body ink and the title are deep navy; the company line, headings, summary figures and burndown line are dark
  teal; the table header band is teal with navy text; the stripe and tint are light teals (`#eef9f8`, `#d9f3f0`) derived from the teal; labels are `#4a5a63`.
  Amber, red and green words are unchanged. The chart's dots are teal with a dark teal ring.
- **Teal on white is 1.85:1** (the brief said about 1.7); either way it is never used for text.

### Contrast of every pair used (WCAG ratios)

| Text / graphic | On | Ratio |
|---|---|---|
| deep navy `#0b1824` (band text, body, title) | teal `#5fd0c6` | 9.68 |
| deep navy | white / stripe `#eef9f8` / tint `#d9f3f0` | 17.94 / 16.70 / 15.40 |
| dark teal `#0f333d` (headings, company line, figures, chart line) | white / stripe / tint | 13.45 / 12.52 / 11.55 |
| dark teal | teal `#5fd0c6` | 7.25 |
| labels `#4a5a63` | white / stripe / tint | 7.16 / 6.66 / 6.15 |
| amber `#8a5a00` | white / stripe / tint | 5.93 / 5.52 / 5.09 |
| red `#9a2f2f` | white / stripe / tint | 7.44 / 6.93 / 6.39 |
| green `#2b6436` | white / stripe / tint | 7.05 / 6.56 / 6.05 |
| teal `#5fd0c6` alone (fills, rules, accents, chart dots) | white | 1.85: never used for text |

The footer text is `#4a5a63` on white (7.16).

**The grey mark beside the teal:** it reads cleanly on white and does not clash, but it is the one neutral element on the page. I did not
recolour it (`design:check` still passes). Whether a teal or navy mark would look better is the owner's decision.

## Checks

- `npm ci`, `npm run css:build`, `npm run demo:build`: ran clean. `npm run design:check`: passed (tokens unchanged, the mark matches).
- `npm run layout:check` (full): passed, 727 views at 360, 390, 820, 1024 and 1440 px.
- `npm run printouts:render`: 13 of 13 rendered.
- Skeleton walkthrough on MariaDB 10.11 (installed with apt, the `ois` database and user as `.env.example` says): **104 passed, 0 failed, in 22 s**
  (fresh database). The new section checks, at 1440, 820 folded and 820 opened: the menu keeps its scroll place on a click, near the foot, and
  on a deep link; and the account menu: rows, dividers, 224 px, above the button, focus, arrow keys, Esc returns to the button, a click
  outside closes it, and a sheet on a phone, in light and dark.
- Demo (no demo test harness exists, so a scratch Playwright script, not committed): the scroll place holds after a click mid-menu (120 stays 120) and
  at the foot (598 stays 598), and the menu opens, moves and closes as above, at 1440 and 390 px, light and dark, with no page errors.
- Screens looked at: the live and demo account menus at 1440 (light and dark) and 390 (light and dark): same width, rows, dividers,
  icons and sheet; the four printouts above.
- CI: not run from here (nothing opens a pull request); the branch is pushed.

## Not verified

- CI on the pushed branch (no pull request was opened, as the rules say).
- The guide and handbook (G1, K1) are not on this branch, so no guide pictures were retaken; the account menu's chapter, when G1 merges, should describe the popover and show a new picture.
- The sample PDFs were checked as images of page 1 of four printouts; the other nine render without error and take the same stylesheet.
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
