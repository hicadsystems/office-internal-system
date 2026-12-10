# Wave 5: polish

Two packages that can run at the same time, by two developers, once the vault, tasks, sprints, time and billing are
merged: WP12 adds the dashboard and exports, X1 makes the system an installable app.

Read `docs/waves/README.md` first: its rules, checks and report note are binding. The demo is frozen and the rules are
strict (owner, 10/12/2026): a rule change or a feature the demo does not show goes in the commit (`Rule change:`) and in
the report's "Rule changes" and "Not in the demo" sections.

---

## WP12 `dashboard-exports`: the dashboard and exports

- **Branch:** `dashboard-exports` · **Needs merged first:** WP7, WP9, WP11
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** `12` (if any) · **Seed:**
  `011_dashboard.sql` (if any)

### Read first
- `docs/PLAN.md`: section 9 (phase 5).
- D1's demo (the dashboard) and every report note so far. **D5's demo** (`docs/design/README.md`, *The gaps closed (D5)*)
  is the design for this package: the Dashboard's tiles and the filtered list each opens, the Developer's view without
  the administrators' surface, the Export dialog and the lists that carry its button; the Invoices page's **Export** and
  **Export Payments** (administrators only, `docs/reports/D5.md`, follow-up of 10/12/2026).
- CIRERMS: `src/modules/dashboard/` (tiles counted from their own tables) and an export (Excel and CSV from the list's
  filters).

> **Dashboard design (owner, 10/12/2026).** Build the dashboard exactly as the demo shows it now. Its redesign is not
> part of this package: package D6 (`wave-6-guide-and-handbook.md`) revisits it at the very end of the project.

### Build (as the demo shows)
1. **Dashboard** (`dashboard.home`): tiles, each counted from its own tables and shown only to those who may open what
   it counts: active projects by status category; renewals due in 30 days (domains, hand-renewed SSL, servers); recent
   deployments; my open tasks and my overdue tasks; the active sprints of my projects (days left, done against
   committed); my hours this week; for administrators, secrets not rotated in `vault.rotation_days` (a setting,
   placeholder 180), the date of the last restore drill, billable hours not yet invoiced, the amount outstanding and
   the overdue invoices. Every tile opens its filtered list (10 a page, like every list). Where a tile or list shows a
   person (recent deployments' "deployed by", my sprints, the people behind a figure), it uses the shared avatar
   component (WP1: the photo when there is one); a project shown on a tile or list uses the project's logo when it has one
   (WP3).
2. **Exports** (Excel and CSV) from the same filtered query as the list: projects, works done, clients, servers,
   domains, environments, tasks, time entries (My Time and Team Time), invoices and payments (administrators only).
   **Never a secret**: the vault exports only the offboarding checklist (WP6). **Exports are not paged** (owner,
   10/12/2026): each holds every row the list's filters match, not the 10 on screen; the walkthrough checks the row
   count against the whole filtered list.
3. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/dashboard-walkthrough.js` (within 5 minutes): each tile's count or sum against its list, a Developer's
dashboard without the administrators' tiles, each export's rows against the list, a Developer refused the billing
exports. Every existing walkthrough still passes. Look
at the dashboard at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP12.md`, then tell the owner.

---

## X1 `installable-app`: the Office Internal System as an installable web app

- **Branch:** `installable-app` · **Needs merged first:** WP7, WP9, WP11
- **AI session:** Sonnet 5.5, effort medium · **Size:** S · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md`: *Frontend* (the installable app, offline).
- D1's demo: the offline page, the offline banner and the update banner.
- CIRERMS: its wave X brief (`docs/waves/wave-X-installable-app.md`), `src/pwa.js`, `public/sw.js`,
  `public/js/core/pwa.js`, `public/js/core/offline.js`, `public/offline.html`, `scripts/build-pwa-icons.js` and its
  `installable-walkthrough.js`.

### Build (copied from CIRERMS, adapted)
1. **The manifest** (`public/manifest.webmanifest`): the system's name and short name, its icons made from the logo
   (`npm run icons:pwa`), and its two colours mirroring the `--sidebar` and `--background` tokens (the only hex
   allowed outside `input.css`).
2. **The service worker** (`public/sw.js`): caches only the app's own static files, listed by the server
   (`src/pwa.js`); **never `/api/`, a PDF, an export, an upload or anything from the vault**; pages network first,
   with `offline.html` when there is no network. Its version is the package version plus a hash of the static files,
   so a new deployment replaces the old cache.
3. **The banners** (`js/core/pwa.js`, `js/core/offline.js`): the update banner offers Reload (the app never reloads
   itself); the offline banner shows while the browser is offline; a list that cannot load says the server cannot be
   reached.
4. **The CSP**: `manifest-src 'self'` and `worker-src 'self'`, nothing wider. **Profile photos** (`/api/profile/photo/...`)
   are under `/api/`, so the worker never caches them: the walkthrough checks it.
5. **Signing out clears what the worker holds** for the signed-in person (it holds no data, but the rule is written
   and tested).
6. `README.md` (installing on a phone and a desktop) and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/installable-walkthrough.js` (within 5 minutes): installable in Chromium, the worker's cache holding no
`/api/` response and no PDF after using every module, the offline page, the update banner after a new version. Every
existing walkthrough still passes. Look at the banners and the offline page at 1440 and 390 px, light and dark.

### Report
`docs/reports/X1.md`, then tell the owner.
