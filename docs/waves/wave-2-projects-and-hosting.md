# Wave 2: projects and hosting

Three packages in a row: WP3 builds clients and projects, WP4 builds hosting on top of them, WP5 adds search and
imports across both. WP5 can run at the same time as WP6 (the vault), by two developers.

Read `docs/waves/README.md` first: its rules, checks and report note are binding. The demo is frozen and the rules are
strict (owner, 10/12/2026): a rule change or a feature the demo does not show goes in the commit (`Rule change:`) and in
the report's "Rule changes" and "Not in the demo" sections.

Common to all three:
- **Lists are 10 rows a page** (owner, 10/12/2026), from the shared page-size constant WP1 and WP2 set; the demo draws
  25 and stays as drawn. Exports are not paged: they hold the whole filtered list.
- **People are drawn with the shared avatar component** (WP1), which shows the photo when there is one and the
  initials otherwise; responses carry a person as `personDto` (`{ id, fullName, photoUrl }`).
- **A project's logo is its avatar everywhere** (owner, 10/12/2026; built in WP3, which owns projects): where a package
  shows a project, use the shared avatar component with the project's logo when there is one; responses carry a project
  as `projectDto` (`{ id, name, logoUrl }`).
- **Read the category, never the name** (`CONVENTIONS.md`, *Database*). Works done is the completed category; Legacy
  is its own category, and lists, counts and reports leave it out unless a filter asks for it.
- **Developers see every project** but edit only those they belong to; an Administrator or the project's lead manages
  members and links. These rules live in the service.
- **The Activity tab** of a record reads the audit trail for that record and its child rows, in plain words; vault,
  sign-in and role rows never show there.

---

## WP3 `projects`: clients and projects

- **Branch:** `projects` · **Needs merged first:** WP1, WP2, P1
- **AI session:** Sonnet 5.5, effort high · **Size:** L · **Migration block:** `03` · **Seed:** `004_projects.sql`

### Read first
- `docs/PLAN.md`: section 3 (core model) and section 4 (the Clients, Projects, Project links, Project members, Repos
  and Project stack rows).
- D5's demo: New Project lands on its Members tab with a **Set Up This Project** strip; Remove Member offers the
  Offboarding Report; the Export button on Clients (`docs/design/README.md`, *The gaps closed (D5)*).
- `CONVENTIONS.md`: *Database* (task keys, `completed_at`, soft delete), *Access, audit and modules*.
- D1's demo: Projects, the project's record and its tabs, Clients, Works Done, a Legacy stub; `docs/reports/D1.md`.
- D3's `project-sheet` and `works-done-report` templates; `docs/reports/P1.md` (how a module adds a printout).

### Build (as the demo shows)
1. **Tables**: `clients` and `client_contacts`; `projects` (name, client, project type, engagement type, status,
   description, start and end dates, `completed_at`, `task_prefix`, `task_counter`, `deleted_at`);
   `project_members` (project, user, role `lead` or `member`; one row per person and project); `project_links`
   (from, to, type `replaces`, `extends` or `migrated_from`, notes); `project_repos` (URL, provider, label, default
   branch, primary flag, one primary per project); `project_stack` (project, tech stack row).
2. **Projects** (`projects.list`): the list (filters: status, client, type, lead; **10 a page**), New Project (a dialog;
   the task prefix is 2 to 6 capital letters, unique, and cannot change once a task exists), the record's tabs
   (Overview, Members, Repos, Stack, Links, Activity; Environments arrives with WP4), soft delete for administrators.
3. **Completion**: entering the completed category sets `completed_at`; leaving it clears it (a confirmation says the
   project leaves Works Done). The audit trail keeps the first completion date.
4. **Legacy stubs**: New Legacy Project needs only a name and, optionally, a client; it takes the Legacy status.
   Repos (and, from WP4, environments) are added to it as to any project.
5. **Links**: link a project to another (a stub included), from either side; a project cannot link to itself.
6. **Members**: an Administrator or a lead adds and removes members and changes roles. Each member and lead is drawn
   with the shared avatar (photo or initials) in the Members tab, the list's lead column and the project's record. A project may have more than
   one lead; one that is not completed, cancelled or Legacy keeps at least one (removing the last is refused).
7. **Clients** (`projects.clients`): list (10 a page), add, edit, contacts; a client with projects cannot be deleted.
8. **Works Done** (`projects.works-done`, view): projects in the completed category, newest `completed_at` first,
   filters (year, client, type), 10 a page.
9. **Printouts** (`projects.printouts.js`): Print on a project's record (`project-sheet`, without the environments
   section until WP4) and on Works Done (`works-done-report`, with the page's filters), in the preview.
10. **Project logo** (owner, 10/12/2026: "when creating a new project add logo upload which serves as projects avatar
    everywhere"; `CONVENTIONS.md`, *Project logos*). WP3 owns projects, so it builds it:
    - New Project and Edit Project get an optional **Logo** field (a dialog, a sheet on a phone) with Choose, Replace and
      Remove. **Not in the demo** (report it).
    - JPEG, PNG or WebP, at most 2 MB, type from the bytes, **no SVG**; WP1's `src/shared/image.js` crops to a square,
      resizes to 256 px and strips metadata, **keeping transparency (stored as PNG or WebP)**; errors `422 LOGO_TYPE`, `413 LOGO_TOO_LARGE`, `422 LOGO_UNREADABLE`.
    - Stored in `storage/logos/` (gitignored), a random name; `projects.logo_file` and `projects.logo_updated_at` (block
      `03`). Served only to signed-in users: `GET /api/projects/:id/logo` (`projects.list` view), `PUT` and `DELETE`
      the same path (`projects.list` edit, and the service's rule: **only an administrator or the project's lead**, not
      a member). `Cache-Control: private`, `nosniff`, the version in the URL.
    - Audited in the transaction: `LOGO_SET`, `LOGO_REMOVE` (never the image); the Activity tab says "changed the logo".
    - `projectDto` and the avatar component's `project` option; WP3 puts it on the project list and the record's header,
      Works Done, Clients' project lists, and the Members and Links tabs. Later packages use the component everywhere else.
    - Checks: upload, replace, remove; a type refused (SVG, text named `.png`); over 2 MB refused; no metadata in the stored
      file; 401 without a session; `/logos/...` not served; a member who is not the lead refused (403), the lead and an administrator allowed; a transparent PNG still transparent; audit rows; light and dark, desktop and phone.
11. Seeds: `004_projects.sql` grants Developer view on all three screens and add and edit on `projects.list`;
   `demo/004_projects.sql`: clients, projects at every stage (a completed one, a Legacy stub linked to its
   replacement), members (`lead1` leading two projects, `dev1` a member of one).
12. `README.md` and `CONVENTIONS.md`: what was built; how WP4, WP6 and WP8 read membership (one function in the
    service, for example `projects.service.roleOf(userId, projectId)`).

### Owner decisions for WP3 (project logos), 10/12/2026: settled, nothing open
1. **SVG is refused.** Logos are JPEG, PNG or WebP only (a clear error for anything else).
2. **Only the project's lead and administrators may add, replace or remove a logo**, not ordinary members: the privilege
   is `projects.list` `edit`, and the service checks the person is an administrator or one of the project's leads (a
   member gets 403 `LOGO_FORBIDDEN`). Anyone signed in who may view the project sees it.
3. **Stored as a 256 × 256 px PNG or WebP, keeping transparency; never flattened onto a background** (user photos stay
   JPEG). Use WP1's `src/shared/image.js` (`jimp`); PNG is the default, WebP where the codec is proven on the host. The
   avatar draws the transparent logo on its own round surface.
4. **Printouts: no logo for now** (`project-sheet`, `works-done-report`, the invoice and the rest stay as designed, which
   are frozen). It may be added later only as a stated change the owner asks for.
5. **`storage/logos/` is backed up with the database and restored with it** (WP2's backup, WP7's restore drill).

### Check
`tests/e2e/projects-walkthrough.js` (within 5 minutes): the membership rules through the API (a member edits, a
non-member is refused, a lead manages members, a Developer cannot delete), completion and reopening, the prefix
rules, Legacy left out of the lists, Works Done, both printouts opening with pages, audit rows, the Activity tab.
Every existing walkthrough still passes. Look at every page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP3.md`, then tell the owner. Say exactly how membership is read, and how a later package puts a project
on a screen (`projectDto`, `avatar({ project })`). Include "Not in the demo" (the Logo field and logos drawn) and the owner decisions above.

---

## WP4 `hosting`: servers, environments, deployments and domains

- **Branch:** `hosting` · **Needs merged first:** WP3
- **AI session:** Sonnet 5.5, effort high · **Size:** M · **Migration block:** `04` · **Seed:** `005_hosting.sql`

### Read first
- `docs/PLAN.md`: section 4 (the Servers, Environments, Deployments and Domains rows, and the notes under the table).
- `CONVENTIONS.md`: *Hosting* (the daily jobs).
- D1's demo: Servers, a server's record, Domains, the Environments tab and Log Deployment; `docs/reports/WP3.md`.
- D5's demo: the Export button on Servers, Domains and a project's Environments; the renewal e-mails (`#emails`); Ctrl K
  finding an environment's URL and a server's IP; the new-project journey (Add Environment, Log Deployment).
- D3's `server-sheet`, `renewals-report` and the environments section of `project-sheet`.

### Build (as the demo shows)
1. **Tables**: `servers` (name, provider, IP or panel URL, OS, renewal date, notes); `environments` (project, type,
   URL, server, lifecycle `active` or `decommissioned`, notes); `deployments` (environment, commit or version,
   deployed at, deployed by, status, notes; **append-only**: no edit, no delete); `domains` (domain, registrar,
   expiry, auto-renew, SSL expiry only when renewed by hand) and `domain_environments`.
2. **Environments** on the project's record (`projects.environments`): add, edit, decommission (a confirmation);
   **Log Deployment** in one click, with its fields prefilled; the latest deployment shown on each environment.
   Members of the project log deployments.
3. **Servers** (`hosting.servers`): list (10 a page), record, "What runs here" (every active environment on it, with its project).
   A server with active environments cannot be deleted.
4. **Domains** (`hosting.domains`): list (10 a page) with expiry pills (30 and 7 days), record, linked environments.
   The environments and deployments lists are 10 a page too; a deployment's "deployed by" shows the person with the
   shared avatar.
5. **Renewal reminders**: a daily job (`hosting.renewals`) e-mails the administrators and the leads of the projects
   concerned, 30 and 7 days before a domain, a hand-renewed SSL certificate or a server renews
   (`hosting.reminder_days`, a setting). A reminder is sent once (a `reminders_sent` row per item, date and
   threshold).
6. **Printouts**: Print on a server's record (`server-sheet`), Renewals Report on Domains (`renewals-report`, the
   next 90 days by default), and the environments section of the `project-sheet` (each with its last deployment).
7. Seeds: `005_hosting.sql` (grants, the setting); `demo/005_hosting.sql`: two servers, environments on several
   projects, deployments, domains with one due in 7 days and one in 30.
8. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/hosting-walkthrough.js` (within 5 minutes): the rules through the API (a non-member cannot log a
deployment, deployments cannot be changed, a server in use cannot be deleted), the reminder job run twice on the same
day sending once, the three printouts opening with pages, audit rows. Every existing walkthrough still passes. Look
at every page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP4.md`, then tell the owner.

---

## WP5 `search-import`: search and imports

- **Branch:** `search-import` · **Needs merged first:** WP4
- **AI session:** Sonnet 5.5, effort medium · **Size:** M · **Migration block:** `05` (if any) · **Seed:** none

### Read first
- `docs/PLAN.md`: section 8 (Search, Import).
- CIRERMS: `public/js/shell/search-palette.js` (Ctrl K) and an Excel upload (for example
  `src/modules/training-drafting/`, Excel Upload: review every row first, then import).
- **D5's demo** (`docs/design/README.md`, *The gaps closed (D5)*): **Administration → Imports** (the type chooser, the
  template columns, the review with problem rows by row, field and problem, the import and its result) and **Ctrl K**
  finding an environment's URL and a server's IP, with what runs on the server.

### Build
1. **Search**: `GET /api/search?q=` (2 characters at least) across projects, clients, repos (URL), environments
   (URL), domains and servers (name, IP), with MySQL `LIKE` (FULLTEXT if the lists grow). It returns only what the
   person may view, and never anything from the vault. Ctrl K shows the results grouped, each opening its record:
   "what runs on this server?" in one search. A result that shows a person (a lead, an owner) uses the shared avatar, and a project's result shows its logo when it has one (Ctrl K). Environments and deployments show the project's logo too.
2. **Imports** (`imports.clients`, `imports.projects`, `imports.servers`, add; administrators only; the review's problem
   rows and the result lists are 10 a page): Download Template
   (Excel), Choose File, Review (every row read first; problem rows listed with row, field and problem), Import (the
   rest in one transaction, with the count). Lookups are matched by name or code; an unknown one is a problem row.
   The uploaded file is deleted from `storage/imports/` once read.
3. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/search-import-walkthrough.js` (within 5 minutes): search by IP, URL and name; a Developer's results;
an import with good and bad rows; audit rows. Every existing walkthrough still passes.

### Report
`docs/reports/WP5.md`, then tell the owner.
