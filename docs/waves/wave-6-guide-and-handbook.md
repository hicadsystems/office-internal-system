# Wave 6: the user guide and the technical handbook

Four packages, once every module is merged; the fourth, D6, is the last package of the whole project. G1 and K1 can run at the same time, by two developers; G2 follows G1.
From then on, every package keeps the guide and the handbook true (`CONVENTIONS.md`, *The user guide and the
handbook*).

Read `docs/waves/README.md` first: its rules, checks and report note are binding. The demo is frozen and the rules are
strict (owner, 10/12/2026): a rule change or a feature the demo does not show goes in the commit (`Rule change:`) and in
the report's "Rule changes" and "Not in the demo" sections.

Common to all three:
- **A project's logo is its avatar everywhere** (WP3), shown by the shared avatar component; pictures use generated demo
  logos or the fallback, and the chapters say how to add one on New Project and Edit Project.
- **Photos replace avatars everywhere and lists are 10 a page** (owner, 10/12/2026). The guide's pictures show demo
  accounts without a real person's photo (a generated picture or the initials), and show 10-row pages; a chapter says
  how a person changes their photo (Getting Started and Administration) and the pages' size where it matters.
- **CIRERMS did this already** (its waves U and V): copy its machinery, its writers' page and its book builders, and
  write this system's content.
- **Pictures and examples use demo data only.** A vault picture shows masked values only; no real name, address,
  server, domain or credential appears in a chapter, a picture or the handbook.

---

## G1 `user-guide`: the guide's machinery, its picture script, the PDF book, Getting Started

- **Branch:** `user-guide` · **Needs merged first:** WP12, X1
- **AI session:** Sonnet 5.5, effort high · **Size:** M · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md`: *The user guide and the handbook*, *Printouts*.
- D1's demo: the guide's Ctrl+H panel and its Back to Guide chip.
- CIRERMS: its wave U brief (`docs/waves/wave-U-user-guide.md`, package G1), `src/modules/guide/`,
  `js/sections/guide.js`, `guide-parts.js`, `js/shell/guide-panel.js`, `guide-back.js`, `scripts/guide/`
  (`shoot.js`, `check.js`), `docs/manual/README.md` (the writers' page) and the `user-guide-book` template.

### Build (copied from CIRERMS, adapted)
1. **The guide module** (`src/modules/guide/`): reads the chapters in `docs/manual/`, cuts each to the signed-in
   person's privileges (a step they may not take is left out, a link to a screen they may not open made plain, an
   empty chapter left out), searches them (2 characters, 25 results: a cap, not a page; the owner confirms whether it becomes 10), and makes the PDF book
   (`renderPdf('user-guide-book')`) from the same cut. Public to the loader, every route behind `requireAuth`.
2. **The pages**: `#guide` and `#guide/:section`; the Ctrl+H panel beside any page on a desktop; the Back to Guide
   chip; a picture that follows the reader's device and theme.
3. **The picture script** (`npm run guide:shots`, `-- --stale` for the changed screens only) on demo data, at desktop
   and phone, light and dark; **the check** (`npm run guide:check`): every screen has its chapter section, every
   picture exists, every link works.
4. **The writers' page** (`docs/manual/README.md`) and **Getting Started** (signing in, enrolling in 2FA, the
   recovery codes, Forgot Password, the lock, finding things with Ctrl K and the guide, installing the app).
5. `README.md` (the guide and its commands) and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/guide-walkthrough.js` (within 5 minutes): the guide cut for an Administrator and for a Developer (no
administration or billing chapter for the Developer), search, the Ctrl+H panel, the PDF book opening with pages. `npm
run guide:check` passes. Every existing walkthrough still passes.

### Report
`docs/reports/G1.md`, then tell the owner. Say exactly how a package writes and updates its chapter.

---

## G2 `user-guide-content`: every module's chapter and its pictures

- **Branch:** `user-guide-content` · **Needs merged first:** G1
- **AI session:** Sonnet 5.5, effort medium · **Size:** L · **Migration block:** none · **Seed:** none

### Read first
- `docs/manual/README.md` (G1's writers' page) and Getting Started.
- Every module's screens on demo data, and its report note in `docs/reports/`.

### Build
1. **One chapter per area**, each section tied to its screen, its tasks written step by step with what each step
   needs: Projects (projects, members, repos, links, Legacy stubs, completing and reopening), Clients, Works Done,
   Hosting (servers, environments and Log Deployment, domains and renewals), Search and imports, the Vault (adding by
   template, revealing and re-authenticating, grants, rotating, wiping, company secrets, the offboarding report),
   Tasks (board, list, My Tasks, comments and mentions), Sprints (the backlog, planning, starting and completing, the
   sprint report), Time (My Time, the timer, Team Time, timesheets), Billing (rates and billing details, drafting,
   issuing, voiding, payments, e-mailing an invoice, the billing report), the Dashboard and exports, Administration
   (users, profile photos and 2FA resets, roles, the audit trail, Static Tables, Settings).
2. **Every picture** from the picture script, on demo data, in both layouts and both themes.
3. The PDF book rebuilt.

### Check
`npm run guide:check` passes; every chapter read on a desktop and a phone; the book opens with every chapter.
`tests/e2e/guide-walkthrough.js` still passes.

### Report
`docs/reports/G2.md`, then tell the owner.

---

## K1 `docs-book`: the developer documents and the technical handbook

- **Branch:** `docs-book` · **Needs merged first:** WP12, X1
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** none · **Seed:** none

### Read first
- `CONVENTIONS.md` in full, every runbook in `docs/runbooks/`, and the report notes.
- CIRERMS: `docs/development/` (README, setup, architecture, modules, database, testing, frontend),
  `docs/runbooks/incident-troubleshooting.md`, `docs/handbook/README.md`, `scripts/docs-book/` and its wave V brief
  (package K1).

### Build
1. **`docs/development/`**, as CIRERMS's, for this system: the overview, local setup, architecture (how a request
   travels; where the key provider, the vault's access function and the daily jobs sit), creating and maintaining a
   module step by step (backend to frontend, with its walkthrough and its printout), the database and migrations,
   testing, the frontend (tokens, kit, CSS and icon builds, the shared avatar, the page-size constant), the profile
   photos (where they are stored, how they are processed, what a backup does not hold).
2. **`docs/runbooks/incident-troubleshooting.md`**: by symptom (cannot sign in, 2FA lost, the cron e-mail missing, a
   PDF fails, the backup failed, a reveal refused, the app restarted, an invoice that will not issue, an invoice
   e-mail not sent), cause and fix.
3. **The handbook**: `npm run docs:book` builds `docs/development/` and `docs/runbooks/` into one Word file and one PDF
   in `docs/handbook/`, with contents and page numbers (CIRERMS's builder, copied).
4. `README.md` (the documentation list) and `docs/README.md` (the documentation index, as CIRERMS's).

### Check
`npm run docs:book` builds both files; both opened and read; every link in `docs/development/` works; the module
guide followed once on a fresh clone to add a throwaway module (then removed).

### Report
`docs/reports/K1.md`, then tell the owner.

---

## D6 `dashboard-redesign`: the dashboard, redesigned (the project's last package)

- **Branch:** `dashboard-redesign` · **Needs merged first:** every other package (WP1 to WP12, C1, P1, X1, G1, G2 and K1)
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** none · **Seed:** none

**Why it is last.** On 10/12/2026 the owner decided to keep the dashboard exactly as the demo shows it until the project
is complete: "Let's use the dashboard how it is currently. We'll come back to this once the project is completed, this
will be the final thing to do." WP12 builds the dashboard as the demo shows it (two surfaces, *At a Glance* and
*Administrators*, `docs/design/README.md`, *The dashboard (WP12)*). D6 comes back to it at the end.

### The design as proposed so far (the owner settles it when D6 starts)
- **The aim** is a calm screen that does not "unsettle the eyes".
- **Four main tiles** at the top: Active Projects, Renewals Due, Deployments, Works Done.
- **One "At a glance" row of small cards** under them, scrolling sideways in its own container (the page never scrolls
  sideways). On a phone the row swipes and the next card peeks in; on a desktop it has a fade at the edges and arrows.
  Cards in a warning state come first, and the row stays neutral (no warning colour) when nothing is late.
  - **Everyone** gets My Open Tasks, Active Sprints and My Hours This Week.
  - **Administrators** also get Secrets Not Rotated, Last Restore Drill, Unbilled Hours, Outstanding Amount and Overdue
    Invoices. A Developer sees no administrators' card and no billing figure, as now.
- Each card still opens its filtered list (10 a page), and every figure is still counted from its own tables. A person
  shown on the dashboard uses the shared avatar component (the photo when there is one), and a project its logo.

### Open question for the owner
Whether **Recent Deployments** and **Renewals** stay side by side under the row, capped at 5 entries each with
**View All**. Ask before building; do not decide it.

### Read first
- `docs/design/README.md` (*The dashboard (WP12)*), `docs/design/demo/25-dashboard.js` (the dashboard as it stands),
  `docs/reports/WP12.md` and `docs/reports/D5.md`, and the dashboard's walkthrough.

### Build
1. Settle the open question and the design with the owner; change the demo's dashboard first (`docs/design/demo/25-dashboard.js`)
   and have it approved, as D1 to D5 did.
2. Then the live dashboard: its screen, its tiles' queries only where a figure changes, the walkthrough
   (`tests/e2e/dashboard-walkthrough.js`) kept true.
3. Colour tokens only; no change to `tokens.css` unless the owner asks. Retake the dashboard's guide pictures
   (`npm run guide:shots -- --stale`) and correct its chapter (`npm run guide:check`).

### Check
Every walkthrough passes on a fresh database; `npm run layout:check` at 360, 390, 820, 1024 and 1440 px, light and dark;
the dashboard looked at on a phone and a desktop in both themes.

### Report
`docs/reports/D6.md`, then tell the owner.
