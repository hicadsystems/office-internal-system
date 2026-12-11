# WP3 report

- Package: WP3 Clients and projects
- Branch: projects
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 11/12/2026

## Built (against the brief, item by item)

- **1, tables** (block `03`): `20261210_030001_create_clients.sql` (`clients`, `client_contacts`) and
  `20261210_030002_create_projects.sql` (`projects` with `completed_at`, `task_prefix`, `task_counter`, `logo_file`,
  `logo_updated_at`, `deleted_at`; `project_members`, `project_links`, `project_repos`, `project_stack`). Every link has its
  foreign key (the Static Tables' in-use check now sees project statuses, types, engagement types and the tech stack in
  use). No procedures, triggers or views.
- **2, Projects** (`projects.list`): the list as the demo (project, client, lead, status; search and the Status, Client,
  Type and Lead filters; 10 a page from `pageOf`), New Project in a dialog (the demo's fields; the prefix 2 to 6
  capitals, unique, fixed once a task exists), the record and its tabs (Overview, Members, Repos, Stack, Links,
  Activity), soft delete for administrators (Delete in the Edit dialog). New Project lands on the new record's Members tab
  with the **Set Up This Project** strip (D5).
- **3, completion**: entering the completed category sets `completed_at`, leaving it clears it; Edit asks first when the
  status leaves Completed ("It leaves Works Done ..."), and the record has the demo's **Reopen** (a lead or an
  administrator) with its confirmation. The trail keeps every `completed_on` change, so the first completion stays.
- **4, Legacy stubs**: `POST /api/projects/legacy` (a name and, optionally, a client) takes the legacy system status; the
  list and Works Done leave the legacy category out; the Status filter's Legacy shows them; repos are added to a stub as
  to any project.
- **5, links**: Add Link (Replaces, Extends, Was migrated from) from either project; the other side reads Replaced by,
  Extended by, Migrated to; never to itself; the same link twice refused.
- **6, members**: Add Member, Make Lead / Make Member, Remove, by an administrator or a lead; several leads allowed; a
  project in the planned, active or on-hold category keeps at least one (409 `LAST_LEAD`). Every person through the shared
  avatar.
- **7, Clients** (`projects.clients`): list (client, main contact, projects, active; search; 10 a page), New Client, Edit,
  Delete (refused with projects: 409 `CLIENT_HAS_PROJECTS`), the client's dialog with its notes, its projects and its
  contacts as cards, Add Contact (and edit or remove a contact).
- **8, Works Done** (`projects.works-done`): the completed category, newest `completed_at` first; search, Year, Client and
  Type; 10 a page.
- **9, printouts** (`projects.printouts.js`): Print on a record (`project-sheet`; its environments section prints empty,
  "No environments recorded yet.", until WP4) and on Works Done (`works-done-report`, with the page's filters, not paged,
  grouped by year), in the app's preview.
- **10, the project logo**: the optional Logo row in New Project and Edit Project (Choose, Replace, Remove); JPEG, PNG or
  WebP from the bytes, no SVG, at most 2 MB; `processSquare` with `{ format: 'png', flatten: false, codePrefix: 'LOGO' }`
  (256 px, metadata stripped, transparency kept); `storage/logos/` under a random name; `GET`, `PUT` and `DELETE
  /api/projects/:id/logo` (served only to signed-in users with `projects.list` view, `private`, `nosniff`, the version in
  the URL; changed only by an administrator or a lead, else 403 `LOGO_FORBIDDEN`); `LOGO_SET` and `LOGO_REMOVE` in the
  trail (never the image or its file name); the Activity tab says "changed the logo" (and "removed the logo").
  `projectDto` (`src/shared/project.js`) and `avatar({ project })`; the logo shows on the project list, the record's head,
  Works Done, the client dialog's projects and the Links tab.
- **11, seeds**: `004_projects.sql` (Developer: `projects.list` view, add, edit; `projects.clients` view;
  `projects.works-done` view) and `demo/004_projects.sql` (five clients, contacts, eight projects at every stage, a Legacy
  stub replaced by Payroll Migration, lead1 leading two projects, dev1 a member of one, repos and stacks).
- **12, documents**: README.md (*What it does*, the demo accounts) and CONVENTIONS.md (*Project logos*, "As built"; a new
  *Projects (WP3)* section; the audit actions).

## Decisions taken where the brief and the design were silent

- **How a later package reads membership**: `projectsService.roleOf(userId, projectId)` from
  `src/modules/projects/projects.service.js` resolves `'lead'`, `'member'` or `null` (a deleted project is `null`). Beside
  it, `contextOf(req)`, `canEdit(ctx, role)` and `canManage(ctx, role)`. WP4, WP6 and WP8 call these; nothing else reads
  `project_members` for a rule.
- **How a later package puts a project on a screen**: select `PROJECT_COLUMNS` (or the same under an alias) and return
  `projectDto(row)` (`{ id, name, taskPrefix, logoUrl }`); draw it with `avatar({ project, size })`.
- **The project's avatar is round**: owner decision 3 says the logo sits on its own round surface, and `avatar.js` (WP1)
  planned the project on the person's circle. Without a logo it is the circle with the task prefix (up to three letters).
  The demo's record head draws a rounded square with the prefix; the head now draws the round avatar (see *Not in the
  demo*).
- **Who may do what** (the demo's assumptions, enforced in the service): an administrator, a lead or a member edits a
  project, its repos and its stack; members, links, the logo and Reopen are an administrator's or a lead's; delete is an
  administrator's.
- **Taking a project out of Completed through Edit** needs the same people as Reopen (a lead or an administrator), so the
  rule cannot be walked around.
- **A Developer may add a project** (the grant the brief gives), and the lead they choose leads it; they are not added
  themselves. Only an administrator or the lead chosen sees the Logo row on New Project.
- **A Legacy stub** may have no client, type, engagement or prefix (it has no tasks); New Project's Status list leaves out
  Legacy (stubs come from New Legacy Stub), Edit keeps it.
- **A stub brought back into work** (a status in the planned, active or on-hold category) needs a lead first (409
  `LEAD_REQUIRED`), so the last-lead rule holds from the start.
- **Repos**: the first repo is the primary one; choosing another primary clears the old one; removing the primary makes
  the next one primary. Providers: GitHub, GitLab, Bitbucket, Other (the demo's list).
- **The Activity tab** reads the trail by record id (`projects` `'<id>'`; members, repos, stack `'<id>/<child>'`; links
  `'<from>><to>'`) and words each row in the service; it is paged 10 a page like every list.
- **The Set Up This Project strip** shows only the step that exists today (Add members). The demo's other four (an
  environment, a deployment, a secret, a grant) are WP4's and WP6's, which add them in `project-record.js`.
- **The Members tab** shows people only; the project's own avatar is in the record's head above it. The Links tab shows
  each linked project with its avatar.
- **Export** (the demo's button on Projects, Clients and Works Done) is WP12's (*Exports*); it is not built here.
- **Remove Member** removes and confirms; the demo's offer of the Offboarding Report arrives with WP6 (no vault yet).
- **The demo administrator is on no project** (`dev2` leads the other demo projects): the skeleton walkthrough deletes the
  demo administrator to prove production seeding, and a membership row would block that delete. An administrator reaches
  every project anyway.
- **The project sheet's facts** leave out the sample's "Tasks Open" (no tasks before WP8); a project with several leads
  prints "Leads".
- **The logo is stored as PNG** (owner decision 3's default); WebP stays possible once its encoder is proven on the host.

## Rule changes

- `CONVENTIONS.md`, *Backend layering* ("Every module has three files, each with one job"): the projects module's service
  layer is split into three files: `projects.service.js` (projects, members, repos, stack, links, activity),
  `projects.clients.js` (clients and contacts) and `projects.logo.js` (the logo), beside `projects.routes.js`,
  `projects.repo.js` and `projects.printouts.js`. The layering is unchanged (no SQL outside the repo, no `req` or `res`
  outside the routes), as the auth module already does with `auth.reset.js` and `auth.twofactor.js`. Why: one service file
  would hold about 1,100 lines. Owner approved: no (stated here for the owner to accept or refuse). The work commit carries
  the `Rule change:` line.

## Not in the demo

- **The Logo field** in New Project and Edit Project (Choose, Replace, Remove), and **logos drawn** as the project's avatar
  on the Projects list, the record's head, Works Done, the client dialog's projects and the Links tab. Why: owner
  decision, 10/12/2026 (a project's logo is its avatar everywhere; WP3 builds it).
- **A project avatar on the list rows and Works Done rows** (the demo shows none there), and **the record's head avatar is
  round** (the demo's is a rounded square). Why: the same owner decision; the brief names those places; owner decision 3
  (a round surface).
- **10 rows a page** on Projects, Clients, Works Done and the Activity tab (the demo draws 25). Why: owner decision,
  10/12/2026.
- **Several leads**: Add Member's hint and **Make Lead / Make Member** on each member (the demo has one lead, and making
  someone lead demotes the other). Why: the brief ("A project may have more than one lead", "changes roles").
- **Edit Project shows the leads read-only** ("Leads are chosen on the Members tab") instead of the demo's Lead select.
  Why: with several leads one select cannot say who leads; the Members tab manages them (the brief).
- **New Legacy Stub** (a button under the list) and **Show Legacy Stubs** (a link that sets the Status filter); the demo's
  note links to one stub. Why: the brief's item 4 (New Legacy Project).
- **Delete** in Edit Project (administrators). Why: the brief's soft delete for administrators.
- **Editing and removing a client's contact** (a pencil on its card); the demo has Add Contact only. Why: the brief's
  "contacts" (add, edit).
- **The Activity tab's rows show the person's avatar** and a pager. Why: photos replace avatars (owner, 10/12/2026); 10
  rows a page.

## Checks

- `tests/e2e/projects-walkthrough.js`: 170 passed, 0 failed, in 28 s (fresh database)
- `tests/e2e/skeleton-walkthrough.js`: 104 passed, 0 failed, in 19 s (fresh database)
- `tests/e2e/accounts-walkthrough.js`: 178 passed, 0 failed, in 61 s (fresh database)
- `tests/e2e/static-tables-walkthrough.js`: 111 passed, 0 failed, in 10 s (fresh database)
- `tests/e2e/printouts-walkthrough.js`: 80 passed, 0 failed, in 13 s (fresh database)
- `npm run checks`: all 6 passed (colours, choices.js, files, commit messages, secrets, design); `npm run layout:check`
  passed (727 views).
- CI: not seen from here; to be read on the branch's last push.
- Screens looked at: Projects, New Project, the record and each tab, Edit Project, Clients and a client's dialog, Works
  Done, at 1440 and 390 px, light and dark (the walkthrough's screenshots and its layout rules on each).

## Not verified

- CI on GitHub (the walkthroughs ran on a local MySQL 8.0 and Chrome; CI's own run is the check).
- A WebP logo upload on the shared host (the stored format is PNG; WebP is read with WP1's codec, as photos are).

## Files outside the package's own module

- `src/shared/audit.js`: the actions `LOGO_SET` and `LOGO_REMOVE`; `logo_file` and `logo_updated_at` never kept (as a
  photo's).
- `src/shared/project.js` (new): `projectDto`, `logoUrl`, `PROJECT_COLUMNS`, for every package.
- `public/js/ui/avatar.js`, `public/js/ui/index.js`: `avatar({ project })` and `projectInitials`, as WP1 left room for.
- `public/js/core/nav.js`: the Projects, Clients and Works Done modules and their pages; the phone's bottom bar Projects.
- `scripts/build-icons.js`, `public/assets/icons.svg`: nine Lucide icons the demo's project pages use (archive,
  git-branch, star, layers, link, unlink, user-minus, phone, external-link).
- `public/css/output.css`: rebuilt.
- `README.md`, `CONVENTIONS.md`: the WP3 sections above.

## For the next packages

- **WP4**: read membership with `projectsService.roleOf` (members log deployments); record environments as
  `table 'environments'`, record id `'<projectId>/<envId>'`, and add the table and its wording to `projectsRepo.activity`
  and `describe` in `projects.service.js`; add the Environments and Deployments tab, fill Where It Runs and the strip's
  steps in `project-record.js`, and the environments rows in `projects.printouts.js` (`printSheet`).
- **WP6**: `vault.access.js` calls `roleOf`; add the Secrets tab, the strip's secret and grant steps, and Remove Member's
  offer of the Offboarding Report (`removeMember` in `project-record.js`; the API answers with `removed`, the person).
- **WP8**: tasks take the next number with `SELECT ... FOR UPDATE` on the project row and `task_counter`; once it is above
  0 the prefix is fixed (the service already refuses a change, 409 `PREFIX_LOCKED`). Add the Tasks tab and the sheet's
  "Tasks Open" fact.
- **WP12**: the Export buttons on Projects, Clients and Works Done use the same filters as `projectsService.list`,
  `worksDone` and `projects.clients.list`.
- **Everyone**: a project in a response is `projectDto(row)`; on a screen `avatar({ project })`.
