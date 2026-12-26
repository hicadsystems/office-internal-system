# The design (approved look and pages)

`docs/design/demo.html` is the Office Internal System's design demo: one file that opens offline in any browser,
built by `npm run demo:build` from `demo-src.html`, the scripts in `demo/` and the colours in `tokens.css`. **The demo
is the design standard** (owner, 09/12/2026): a build package makes its screens match it, and where the code and the
demo differ the code is wrong. A design change goes into this folder first, the owner approves it, and then it is built; anything the demo lacks is raised in the package's report, not invented
(`docs/waves/README.md`, *Design first*). `components.md` names the kit part each page uses.

> **The demo is finished and frozen (owner, 10/12/2026).** The design phase is closed: this demo, the printout designs
> (`printouts/`) and `tokens.css` are the approved standard (D1 to D5, the design standard and the design touches are
> all done). Nobody changes them unless the owner asks, and any change is stated: a `Rule change:` line in the commit and
> a "Rule changes" section in the report (`docs/waves/README.md`, section 4). A build package matches the demo and never
> edits it. Two owner decisions of the same day are **not drawn in the demo** and are built anyway, each reported under
> "Not in the demo": *Profile photos* (with project logos) and *Page size*, below.

Everything in the demo is invented, and nothing is saved: Save, Delete and the like close the dialog and show a
toast. The exceptions are the two journeys in *The gaps closed (D5)*, which keep what they make in memory until the
page is reloaded.

## Owner decisions after the freeze (10/12/2026): not in the demo

These are agreed and binding (`CONVENTIONS.md`). The demo stays as drawn; where it differs, the build follows the
decision, and the package that builds it says so under "Not in the demo".

### Profile photos replace avatars

A user can upload a real profile photo (JPEG, PNG or WebP, at most 2 MB, cropped to a square and resized on the server,
EXIF stripped; built in WP1). Once a user has one, it replaces their initials avatar **everywhere a person is shown**: the
side menu's account button and the account menu; Manage Users and the user dialogs; task assignees, mentions, comments
and activity; project members and leads; sprint boards, Team Time and the audit trail; search results; and any other
place the demo draws an initials avatar (the demo's pages for projects, users, vault, tasks and sprints call the kit's
`avatar()`). Without a photo the initials avatar stays, **same size and same round shape**. The demo draws initials
only, and has no screen to choose, replace or remove a photo (the build adds a **My Photo** row in the account menu and
a **Photo** row in Manage Users' dialogs, in the kit's existing style). `components.md`, *Avatar*, describes the
component.

### Project logos are the projects' avatars

A project can have an uploaded logo (JPEG, PNG or WebP, at most 2 MB, square, 256 px, transparency kept, metadata stripped;
no SVG; only the lead and administrators change it; built in WP3). Once it has one, it replaces the project's initials or icon avatar **everywhere a project is shown**: the list and
the project's header, Ctrl K, task cards and the board, sprints, the backlog, time entries and Team Time, invoices and their
lines on screen, the dashboard, Works Done, environments and deployments, the audit trail and any other place. Without a
logo the demo's avatar stays. The demo has no logo upload on New Project or Edit Project and draws no logos; the build adds
an optional **Logo** field to those dialogs. The printouts do not carry the logo for now (frozen; it may be added later only as a stated change the owner asks for).

### Page size

Every paged list is **10 rows a page** by default, on the server and in the browser (owner, 10/12/2026); exports are not
paged and hold the whole filtered list, and a task board's columns are not paged (a board is seen whole). The demo draws **25**: its list kit (`demo/01-kit.js`, the pager's "Page n of
⌈rows ÷ 25⌉" and its disabled Next at 25 rows) and the words "25 a page" on the Tasks list, the Team Time description
and the Export dialog ("not only the 25 on screen"), and so does this file below. They stay as drawn; the live code
follows the decision.

## Using the demo

- It opens on **Sign In**. The three demo accounts fill the form: `adaeze` (Administrator), `ifeoma` (Developer) and
  `chidi` (an account at its first sign-in). Any password works; `wrong` shows the error. On the 2FA step any code
  works except `000000`.
- The **demo bar** (desktop top bar, right) is not part of the app:
  - **As Administrator / As Developer** switches who is signed in: the rail, buttons and tabs follow the role.
  - **Data** cycles a page's data through Normal, Empty, Loading and Error.
  - **Show** opens what is not a page: sign in and its other steps, first sign-in, Forgot Password, the session lock,
    the offline and update banners, the offline page, the guide's panel, the toasts and the e-mails the system sends.
  - **Phone Preview** opens the page in a 390 px frame.
- The **theme** button (sun or moon) switches light and dark, as the app's does. The device's setting decides until
  someone chooses.
- On a desktop, **Ctrl K** opens search and **Ctrl H** opens the guide's panel beside the page.

## The look (approved by the owner, 09/12/2026)

### The palette: slate grey

`tokens.css` holds the approved colours, the only place a colour is defined. `public/css/input.css` imports it
(`@import "../../docs/design/tokens.css";`, which the Tailwind CLI follows) and defines none, and `npm run
demo:build` compiles `input.css` as it is, so the app and the demo share one set of values and can never differ.
`npm run design:check` fails if `input.css` defines a colour token or loses the import. The Dockerfile's build stage
copies `tokens.css` so `npm run css:build` works there too.

Light mode is a neutral off-white (`#f8f8f6`) with near-black ink (`#1f2328`) on a soft grey page gradient; dark mode
is deep grey surfaces (`#1c1e22`, never black) with off-white ink. Every text pair is WCAG AA or better, with its ratio
written beside it in `tokens.css`.

| Role | Light | Dark | Notes |
|---|---|---|---|
| Primary (Save, Add, Sign In) | `#374151`, text `#f8f8f6` 9.69:1 | `#d1d5db`, dark text 12.63:1 | Slate |
| Secondary (Print, Export) | `#4b5563` 7.11:1 | `#9ca3af` 7.33:1 | A lighter slate, so Print never competes with Save |
| Destructive | `#d9534f` | `#e0625d` | Delete, Wipe, Reset 2FA |
| Sidebar | `#333c49` to `#1f2630` | `#16181c` to `#0f1114` | Its labels 5.52:1 and 6.43:1 |
| Text on surfaces | `#1f2328` 14.86:1 | `#e8e8e4` 13.59:1 | Muted text 5.88:1 and 6.74:1 |
| Status | success, warning, info, error on soft fills, 4.53:1 to 4.57:1 | 6.41:1 to 8.16:1 | Pills, banners, notes |

No white anywhere, and no colour outside the tokens. A lookup row's `color` is one of the token names `success`,
`warning`, `info`, `error`, `brand` and `muted`, picked from swatches in Static Tables.

D1 had proposed a teal palette (from the company logo) and a teal mark; the owner chose the slate look the live
application already had, and the demo follows it. **The printouts are the one exception** (owner, 10/12/2026): they
take a teal theme of their own, see *Printouts*. The app and the demo stay slate, and `tokens.css` is unchanged.

**One more decision that went to the live app** (owner, 10/12/2026): the account menu. The demo showed it as a
centred dialog; the owner chose the live app's popover (a sheet on a phone). The demo now holds that menu, so it is
the standard again; see *The shell*.

### The mark

`assets/logo.svg`: the grey "OIS" square, the system's own mark. `public/assets/logo.svg` and the printouts' copy
(`printouts/assets/logo.svg`) are identical copies, which `npm run design:check` enforces. The HICAD logo itself is the
company's and is not changed. The sign-in page shows the mark with "Office Internal System".

### Adopting the look (done)

The live code follows the demo by import: `input.css` imports `tokens.css`, and the mark is the same file in both
places. Nothing is copied by hand any more. To change a colour: change `tokens.css`, get the owner's approval, run
`npm run css:build` and `npm run demo:build` (and `npm run printouts:render` if a print colour moves), and commit the
outputs.

The mark's two copies, the manifest's two colours and the printouts' print colours (`printouts/printout.css`,
and `helpers.js`, which no longer mirror the tokens: they are teal) are the only literal colours
outside `tokens.css`.

## The shell

- **Rail** (desktop): the mark and name, then the areas:
  - **Work**: Dashboard, Projects, Clients, Works Done, Tasks;
  - **Hosting**: Servers, Domains;
  - **Vault**;
  - **Administration**: Users, Roles, Audit Trail, Static Tables, Settings.

  A module another package designs shows a **Soon** pill (Tasks and Vault: D2). A role sees only the modules it may
  open; a Developer has no Administration group. The account at the foot opens the account menu. The rail folds to
  icons (the button left of search); see *The menu folds by itself* below.
- **Top bar**: fold, then **search** (Ctrl K) across screens and records (projects, clients, repos, URLs, domains,
  server IPs; WP5 makes the record search real), then light and dark.
- **Phone** (760 px and below): a header with the mark or a back arrow, the page title, search and the account. The
  bottom bar has Home, Projects, Tasks, Vault and **More**, a sheet of every module as tiles. **New Project** floats
  bottom right on the projects list.
- **Module tabs**: a strip under the top bar on desktop, chips on a phone. Only Static Tables has several pages in
  D1's scope.
- **Account menu** (the live app's menu, owner, 10/12/2026): Change Password, Lock Screen; Dark or Light Mode, User
  Guide, Download App (X1); Sign Out. On a desktop it is a popover 224 px wide that opens **above the account button**,
  its left edge on the button's (below it when there is no room), with muted icons, thin dividers between the three
  groups and no red (Sign Out included). It has no heading: the button already names the person. The first row has the
  focus; the arrow keys move, **Esc** closes it and returns to the button, and a choice, a click outside, a scroll, a
  resize or Tab also close it. On a phone (760 px and below) it is a bottom sheet titled with the name, with
  "adaeze · Administrator" under it and full-height rows. It is not a centred dialog any more.
- **The menu keeps its scroll place** (owner, 10/12/2026): choosing an item, or any redraw, leaves the side menu where
  it was; if the current item is out of view (a page load, a deep link) it scrolls only as far as needed to show it,
  never to the top. This holds for the full menu, the folded icon rail and the menu opened over the page below 1000 px.
  The phone has no side menu (its More sheet is a dialog that opens at the top each time).
- **Dialogs** are centred on desktop and a bottom sheet on a phone, with the buttons at the foot (stacked full width
  on a phone). **Confirmations** sit above a dialog for anything that removes, resets, reopens or deactivates.
  **Toasts** sit bottom right (above the bottom bar on a phone) and never cover a dialog's buttons.
- **States** of every list: Normal, Empty (an icon, a title, a line, and the add button where one belongs), Loading,
  and Error ("Cannot Reach the Server" with Try Again, never "nothing found").

## Accounts

| Page | What it shows |
|---|---|
| Sign In | Username, password (with the eye), Forgot password?, Sign In. The mark and name at the left on desktop |
| 2FA step | "Two-Step Check": signing in as whom, a 6-digit code, or **Use a recovery code instead** (XXXX-XXXX). A note that a lost phone is reset by an administrator |
| First sign-in, step 1 | Choose Your Password: the one-time password, the new one with its four rules ticking as it is typed, the confirmation. Sign Out is the only other way out |
| First sign-in, step 2 | Set Up Two-Step Sign-In: three numbered steps, the **QR picture**, the **secret as text** with Copy, and the first code |
| Recovery codes | The **ten codes shown once**, numbered, with **Copy** and **Download**, a note on keeping them apart from the phone, and "I have saved my recovery codes" before Continue |
| Session lock | The person's initials, name and role, the password, Unlock, Sign Out. Locked after `SESSION_IDLE_MINUTES` |
| Forgot Password, step 1 | The username and Send Code |
| Forgot Password, step 2 | The same message whatever the username, the code, the new password with its rules, and the note that **2FA is still needed to sign in** (it resets the password only) |
| Manage Users | Accounts with name and username, role, **2FA** (On, Off, Not enrolled yet) and status. Search, Role and Status filters (a Filter sheet on a phone). The **warning when fewer than two active administrators have 2FA**. A row opens the account's details. With the grant: Edit, Reset Password (a one-time password shown once), **Reset 2FA** (confirmation: sessions end, codes stop, enrol again) and Deactivate or Reactivate. Never on your own account |
| Add or Edit Account | Username (fixed once made), Full Name, Role, E-mail. Adding shows the one-time password once |
| Manage Roles | Roles with their description and number of users. A role's dialog is the **privilege grid**: each screen with its actions as chips, grouped by module. The Administrator role is read-only (every privilege, new ones included). Deleting a role with users is refused |
| Audit Trail | Filters (action, table, performed by, record, from, to), then the list newest first. A row opens the entry with **What Changed** (field, before, after). Read only; never a password or secret. The vault's REVEAL, GRANT, REVOKE, WIPE and ROTATE have their own pills |
| Settings | One card per module (Sign-in, Vault, Hosting) with each value, its unit and a plain line on what it does. Edit opens the group's values; Save asks to confirm. A note says the values are placeholders until the owner sets them |
| Change Password | Current, new and confirm; the other sessions are signed out |

## Static Tables

One page per table, as tabs (chips on a phone):
- Project Statuses, with a category;
- Project Types and Engagement Types;
- Environment Types, with a Production flag the vault reads;
- Deployment Statuses;
- Tech Stack, with a category.

Each list shows the name as a coloured pill, the code, the category or flag, and the status. A **lock** marks an
`is_system` row. The dialog has Name, Code, the category, Sort Order, the **colour as six token swatches** and Active.
A system row says why its code and category are fixed, and has no Delete. Deleting a row in use is refused and makes
it inactive instead. **Print** is the table's Print List (D3's `static-table-list`).

## Projects

| Page | What it shows |
|---|---|
| Projects | Every project but legacy stubs: name with key prefix and type, client, lead, status pill. Filters: **status, client, type, lead**. New Project (the floating button on a phone) and Export. A link to the legacy stubs |
| New Project | Name, Client, Task Key Prefix (2 to 6 capitals, unique), Project Type, Engagement Type, Status, Lead, Start and End dates (`dd/mm/yyyy`), Description |
| The project's record | The prefix badge, name, status pill, client, type and lead. **Print** (D3's project sheet), Edit (an administrator, the lead or a member), **Reopen** on a completed project (the lead or an administrator). Seven tabs, chips on a phone |
| Overview | Details as label and value rows ("N/A" when empty), with the status's category beside it; **Where It Runs**: each environment's type, URL and last deployment |
| Members | The lead and the members. Add Member and Remove only for an administrator or the lead, with a note on what a member reaches in the vault |
| Repos | Each repo's URL, label, provider, default branch and a Primary pill |
| Stack | Technologies grouped Frontend, Backend, Database, Hosting; Edit Stack picks chips |
| Environments and Deployments | One card per environment: type, a Production pill, lifecycle, URL, server, and its deployment history newest first, with the last one marked. **Log Deployment** opens a dialog: commit or version, deployed at, status, notes, deployed by the person signed in. The history is append-only |
| Links | Replaces, Extends, Migrated from (and their reverse) to another project, with notes |
| Activity | The project's changes in plain words, from the audit trail (never vault, sign-in or role rows) |
| Reopen confirmation | "Reopen Fleet Tracker? It leaves Works Done and its completion date is cleared; the activity log keeps the first one" |
| Legacy stub | A project in the Legacy category: a note says it is an old system kept on record for its server, files and secrets; reports ignore it. "Old Payroll (Access)" shows one |
| Clients | Client, main contact, projects and active projects. A client's dialog: notes, its projects as links, **contacts as cards** (name, role, e-mail, phone) with Add Contact. Deleting a client with projects is refused |
| Works Done | Completed projects, newest first, with description, client, type and completion date. Filters: **year, client, type**. Print (D3's works-done report) and Export |

## Hosting

| Page | What it shows |
|---|---|
| Servers | Name and address, provider and OS, **What Runs Here** (count and project names) and the renewal pill. Print is the renewals report |
| A server's record | Details; **What Runs Here**: each environment on it with project, URL, last deployment, type and lifecycle; a note that its credentials live once in the vault. Print is D3's server sheet |
| Server dialog | Name, Provider, IP or Panel URL, OS, Renewal Date, Notes, and a reminder that passwords go in the vault |
| Domains | Soonest first: domain and registrar, **domain expiry pill**, **SSL expiry pill** (only when renewed by hand; otherwise "Automatic") and how many environments use it. A legend explains the pills. A domain's dialog has Mark Renewed and Edit |
| Expiry pills | Green beyond 30 days (shows the date), **amber within 30**, **red within 7** or expired ("Expired 10 days ago"). They match the 30 and 7 day reminders |
| Log Deployment | From an environment card (see Projects) |

## Around the pages

- **Print** is on the project's record, Works Done, a server's record, Servers and Domains (renewals report) and each
  Static Table (Print List). It opens the app's **PDF preview** dialog: Close, Download PDF, Print, never a new tab.
  The page inside is D3's design; P1 makes it.
- **Export** (Excel) is on Projects and Works Done, and follows the filters (WP12).
- **The offline banner**: amber, under the top bar: "You are offline. Changes cannot be saved until the connection
  returns", with Retry.
- **The update banner**: brand-coloured, across the top: "A new version is ready", with Reload and Later. The app never reloads
  itself.
- **The offline page** (`offline.html`): the mark, "You Are Offline" and Try Again.
- **The guide's Ctrl+H panel** (desktop): the chapter for the page in view beside it, with a search and Open Full
  Guide. On a phone the guide is a page.
- **Back to Guide**: a chip at the bottom of a page opened from the guide.
- **The dashboard** shows where WP12's tiles sit (active projects, renewals due, recent deployments, works done) in
  D1's look. WP12 designs the tiles themselves.
  (D6 redesigned it at the end of the project: *The dashboard (WP12, redesigned by D6)*.)

## Questions the plan did not answer (what the demo assumes)

1. **The palette**: one, the slate look the owner approved on 09/12/2026 (D1's teal proposal was not taken).
2. **The mark**: the grey OIS square the owner approved. The HICAD logo is not used inside the app.
3. **Admin pages in the rail**: each of Users, Roles, Audit Trail, Static Tables and Settings is its own rail item (as
   the brief lists them), not one Administration module with tabs as in CIRERMS.
4. **Static Tables' first page**: Project Statuses. The six tables shown are the plan's lists that are tables;
   Task Types, Task Priorities and Payment Methods arrive with their packages.
5. **Who may edit a project**: an administrator, the lead or a member (Edit). Members and links: an administrator or
   the lead (CONVENTIONS, *Access*). Reopen: the same as members. The demo hides buttons by these rules when "As
   Developer" is chosen; the service enforces them.
6. **Legacy stubs** are left out of the Projects list and reached through a filter (reports ignore them).
7. **Projects list columns**: project (with prefix and type), client, lead, status. Dates are in the record.
8. **Works Done** lists only the Completed category, newest completion first; Cancelled projects do not show.
9. **Domains**: the SSL column shows a date only for a certificate renewed by hand. A domain may be linked to several
   environments.
10. **Mark Renewed** on a domain is a shortcut to set the next expiry. It is the brief's "renewals" made usable; drop
    it if unwanted.
11. **The 2FA column** on Manage Users: On, Off, or "Not enrolled yet" for an account that has not signed in.
12. **Recovery codes** are `XXXX-XXXX` (8 characters from a 32-character set), ten of them.
13. **Settings shown**: the placeholder values from CONVENTIONS, *Open items* (lockout 5 tries and 15 minutes,
    re-authentication 15 minutes, 30 reveals an hour, 180-day rotation warning, 30 and 7 day reminders). Billing's
    join with D4.
14. **The bottom bar** on a phone: Home, Projects, Tasks, Vault, More.
15. **The dashboard** greets the person and shows four tiles and two lists as a frame for WP12.

## The vault and tasks (D2)

### The vault

Secrets live where they belong, and every list is **masked**: label, template, scope and last rotation, never a value.

| Page | What it shows |
|---|---|
| A project's **Secrets** tab | Project Secrets (API keys, accounts), then one card per environment (the URL as its title, a line saying who reaches it), then **Production Grants**. Add Secret on each card for those who may add there |
| A server's **Secrets** | On the server's record: one card, "kept once for every project on this server" |
| **Vault** (My Secrets) | Three plain promises (encrypted, revealed on demand, recorded), then every secret the person reaches across projects, environments and servers. Filters: scope, template, project. A note says where to add a secret |
| **Company Secrets** | Administrators only: the registrar, the cloud root, the app stores. Anyone else gets the not-allowed state |
| A secret's dialog | Its template, scope, a Production pill, the last rotation (amber after 180 days, with a note to rotate). The values are dots; **Reveal** opens the re-authentication dialog, then shows the values with **Copy** beside each secret field. An amber line says it was recorded and that closing forgets it; **Hide** masks it again. **Mark Rotated** confirms and sets today; **Wipe** confirms; Edit |
| Re-authentication | "Confirm It Is You": the password, or a 2FA code (two tabs); it lasts 15 minutes, so a second reveal soon after does not ask again; 30 reveals an hour at most |
| Add and Edit | Pick the template first (VPS, cPanel, Database, Generic as four tiles). Then: the label (with "never put the secret in the label"), the scope (fixed: where Add was pressed), the template's fields (password fields masked; on Edit, "unchanged unless you type a new one"), and for Generic, **key and value pairs** with Add a Pair. Notes are encrypted with the values |
| Wipe | "Its value is destroyed and cannot be recovered by anyone. The record stays, marked wiped, for the Audit Trail." A wiped secret is struck through with its date and cannot be opened |
| **Not allowed** | A production secret the person is not granted shows a lock, a red "Not allowed" pill and no way in, with a note: ask the project's lead for a grant. They see that it exists, never its value |
| Grants | On the project's Secrets tab: who, to what (a secret, or every secret of a production environment), by whom, when, and an expiry pill. **Grant Access**: a member, what, an optional expiry. **Revoke** confirms. Only an administrator or the lead |
| **Offboarding Report** | Administrators: pick a person, then every secret they revealed (secret, scope, last revealed, **rotated since**: green Yes with the date, or red "No: change it"). Print is D3's offboarding checklist. Built from the trail's REVEAL rows; never a value |

The demo's revealed values are visibly fake (`demo-Not-A-Real-Pass-7`). Revealing works in the demo only to show the
layout.

### Tasks

| Page | What it shows |
|---|---|
| **Board** | One project at a time (the picker), and an assignee filter. Columns by status, **grouped by category** (To Do: Backlog, To Do; In Progress: In Progress, In Review; Done: Done), each with its count. Cards show the key and type icon, the title, priority (Urgent has a flag), due date (amber within 2 days, red when overdue), subtasks done of total, comments and the assignee. **Drag** a card to another column on a desktop, or use **Move** (on hover) |
| Board on a phone | Status chips with counts (one column at a time), cards full width, and **Move** on every card: a sheet of the statuses grouped by category, the current one marked "Now". No dragging |
| **List** | 25 a page: task (key, project, title), assignee, status, priority. Filters: **project, assignee, status, priority, type** |
| **My Tasks** | What is assigned to the person and not done: Overdue, Due This Week, Later |
| A project's **Tasks** tab | Its tasks as the list, the next key, Open the Board, New Task |
| The task's dialog | The **key** in the title (FLT-41). Status, priority and type pills; title and description. **Subtasks** (one level deep, said under them), each with its key, status and assignee, with Add Subtask. **Comments** with **@mentions** highlighted ("they get an e-mail"), and an **Activity** tab. At the side: project, status (changeable), assignee, reporter, priority, type, due date. Edit, Delete (with a confirmation: the key is not reused) |
| New Task and Edit | Project (the key it will get is shown), type, title, description, status, priority, assignee, due date, and parent task (making it a subtask) |

### Static Tables added

Task Statuses (with a category: To Do, In Progress, Done), Task Types and Task Priorities.

### Questions the plan did not answer (what the demo assumes)

1. **Where secrets live on screen**: on the project's Secrets tab (the project's own, then each environment's), and on
   the server's record. The Vault page lists what the person reaches. Company Secrets is a tab of the Vault for
   administrators.
2. **Who may add a secret**:
   - an administrator anywhere;
   - a lead on their project and its environments;
   - a member on the project and its non-production environments.
3. **The Vault's rail item** opens My Secrets, with tabs for Company Secrets and the Offboarding Report (both for
   administrators).
4. **Re-authentication** offers the password or a 2FA code as two tabs.
5. **A grant** is to one secret or to every secret of a production environment, for a member only, with an optional
   expiry.
6. **Hide** after Reveal masks the values again without closing the dialog.
7. **Rotation warning**: amber after 180 days (`vault.rotation_days`).
8. **The board** shows one project at a time; the list shows all projects.
9. **Board columns** are the statuses, under their category, in sort order. Backlog is a status in the To Do category.
10. **Due-date pills** turn amber within 2 days and red when overdue; done tasks are grey.
11. **The project's record** gains Secrets and Tasks tabs (nine tabs; chips scroll on a phone).
## Printouts (D3)

`docs/design/printouts/` holds the approved printouts:
- each template (`<name>.hbs`) with its sample data (`<name>.sample.json`, invented) and its sample PDF (`pdf/`);
- the shared parts (`partials/`), `printout.css`, `helpers.js`, the fonts (Inter, kept in the folder) and the mark
  (`assets/logo.svg`).

`npm run printouts:render` renders every sample, or one with `-- <name>`. It needs Handlebars (`npm i --no-save
handlebars` until P1 adds it) and Playwright; `CHROME=<path>` picks the browser. Nothing is fetched from the
internet.

### The teal theme (owner, 10/12/2026)

The printouts follow the CIRERMS printout house style (no filled bands: a header has no fill, table heads are brand-coloured
text over a rule, rows are white with hairlines, group and total rows at most a pale tint), in teal. The app and the demo
stay slate. Colours live in `printout.css` (the chart's in `helpers.js`):

| Role | Colour | Used for | Contrast |
|---|---|---|---|
| Brand | `#18756d` | header rule, table-head text and rule, section headings and numbers, summary rules and figures, totals rules, chart lines | 5.52:1 on white, 5.10 on the tint, 5.14 on the stripe |
| Deep | `#0f333d` | the title, the grand total | 13.45:1 on white, 12.43 on the tint |
| Accent | `#5fd0c6` | the bar under each heading, the thin line under the header rule, the note's and invoice boxes' edge, a second chart series | 1.85:1 on white: never text |
| Ink | `#0b1824` | body text | 17.94:1 on white, 16.58 on the tint, 17.27 on the note |
| Muted | `#5b6169` | labels | 5.9:1 on white, 5.78 on the tint, 5.82 on the stripe |
| Border | `#d6d8dc` | hairlines | not text |
| Stripe, tint, note | `#f5f7f9`, `#eef8f7`, `#f5fcfc` | barely visible stripe; group and total rows; note fill (the accent at about 6%) | fills |
| Amber, red, green words | `#8a5a00`, `#9a2f2f`, `#2b6436` | status words | 5.93, 7.44, 7.05 on white; 5.48, 6.88, 6.51 on the tint |

The mark stays the approved grey; it reads cleanly beside the teal, and recolouring it is the owner's call.

### The house style

- **Header**:
  - the mark, "HICAD SYSTEMS LIMITED" and "Office Internal System";
  - a reference at the right where there is one (FLT, SRV-2);
  - the title in dark teal, a subtitle, and the **filters** as "Label: value" ("All" when not set);
  - a teal rule under it with a thin accent line below.
- **Facts**: label and value on one row with a hairline, two or three columns; "N/A" when empty.
- **Summary strip**: totals between two teal rules, the figures in teal; red for what is overdue or must change, amber for what is due soon.
- **Tables**:
  - the header (teal text over a teal rule, no fill) repeats on every page, rows never split, and rows have hairlines and at most a barely visible stripe;
  - group rows are tinted (by year, month or project);
  - codes and dates are in a fixed-width font, and "-" marks an empty cell;
  - a cell can be red, amber or green.
- **Footer** (every page): "Office Internal System | Generated by: name | dd/mm/yyyy hh:mm" and "Page n of m". A
  confidential printout starts with CONFIDENTIAL.
- **Watermark**: the mark, very faint, behind each page.
- Portrait or landscape per printout; A4; at most 3,000 table rows (`render.js` refuses a sample over it); dates
  `dd/mm/yyyy`.
- **Never a secret**: no printout has a field for a value. The vault's printouts carry labels and where each secret
  lives.

### The printouts

| Printout | For | Printed from | Layout | Data shape |
|---|---|---|---|---|
| `static-table-list` | A lookup table's values | Each Static Table's Print | Portrait | `filters` (search, status); `table` (no, name, code, category, colour, system, active) |
| `project-sheet` | Everything about one project on paper | The project's record | Portrait | `ref` (the key prefix); `facts` (client, status, type, engagement, lead, prefix, dates, open tasks); `description`; `members`, `repos`, `stack` (by category), `environments` (with the last deployment), `links` |
| `works-done-report` | Completed work, for proposals and reviews | Works Done | Landscape | `filters` (year, client, type); `summary` (projects, clients, by type); `table` grouped by year (project, client, type, engagement, started, completed, lead) |
| `server-sheet` | One server and what depends on it | The server's record | Portrait | `facts` (provider, address, OS, renewal, notes); `runs` (project, environment, URL, lifecycle, last deployed; decommissioned struck through); `domains` |
| `renewals-report` | What is due: domains, hand-renewed SSL, servers | Servers, Domains | Portrait | `filters` (within, kinds); `summary` (expired, within 7, within 30, in all); `table` grouped by month (due, what, name, registrar or provider, auto, time left in red or amber, used by) |
| `offboarding-checklist` | Passwords to change when someone leaves | The vault's Offboarding Report | Portrait, CONFIDENTIAL | `summary` (revealed, rotated since, to change); `facts` (person, username, role, status, projects, grants); `table` (no, secret label, where it lives, template, last revealed, rotated since, a Done tick box); signatures (changed by, checked by). **Never a value** |
| `task-report` | The filtered task list | Tasks (board, list) | Landscape | `filters` (project, assignee, status, priority, type); `summary` (tasks, urgent, overdue, unassigned); `table` grouped by project (key, title, type, status, priority, assignee, due) |

### Questions the plan did not answer (what the printouts assume)

1. The company line reads "HICAD SYSTEMS LIMITED", with the system's name under it.
2. Only the offboarding checklist is marked CONFIDENTIAL. The others hold no secret and no personal data beyond names.
3. The renewals report covers a window (30 days by default) and includes anything already expired.
4. The task report prints open tasks by default (status "Not Done"); the filters on screen decide.
5. The offboarding checklist has two signatures: who changed the passwords, and the administrator who checked.
6. The fonts are Inter only (CIRERMS also used a serif for titles; a single sans keeps the company's modern look).

## Sprints, time and billing (D4)

### The rail

Under **Work**: Backlog and Sprints, My Time, Team Time. A **Billing** group (Invoices; Rates and Billing Details)
that only administrators see; a Developer who opens a billing address gets the not-allowed state. While a timer runs,
the top bar shows a green chip with the elapsed time on every page.

### Sprints

| Page | What it shows |
|---|---|
| **Backlog and Sprints** | One project at a time (the picker). The **active sprint** (name, Active pill, dates, days left, goal; its tasks, points done of committed), then each **planned sprint** with Start, then the **Backlog** (tasks in no sprint and not done) with New Task. Counts and points on every heading. Closed sprints below, each with Print. Drag a task between sprints on a desktop, or **Move to Sprint** from its menu |
| New and Edit Sprint | Name, goal, start and end dates. Leads and administrators only; members move tasks |
| **Start** | Confirms the dates and what it commits (tasks and points); refused while another sprint of the project is active |
| **Complete** | Says how many tasks are unfinished and where they go: the next planned sprint or the backlog. Done is counted from the closing snapshot |
| The sprint's dialog | Goal; Dates (days left), Committed (at Start), Done, Carried Over; the **burndown** (points left, a snapshot a day, against the ideal line). Print is the sprint report |
| Board and tasks | The board gains a **Sprint** filter (the active sprint by default). A card shows its points; the task's dialog shows Sprint and Points, and its form sets them. Points are optional |

### Time

| Page | What it shows |
|---|---|
| **My Time** on a desktop | The week (Monday to Sunday, today ringed): each day's entries as small cards (time, project, task and note, Not billable, a lock when on an invoice) with the day's total and Log. Totals: this week, billable, not billable. Previous and next week; Print is the timesheet |
| **My Time** on a phone | A strip of the week's days; one day at a time, its total and its entries |
| **The timer** | Start (project, optional task and note). While it runs: the start time, the elapsed time, what it is on, and **Stop**, which opens Log Time with the minutes rounded up for the person to check and save. Only the start is kept on the server |
| **Log Time** | Date (no future dates; after 31 days only an administrator), project (only those the person belongs to), task, hours and minutes (24 hours a day in all), billable, note. Edit adds Delete. An entry on an invoice cannot be opened for change: it says why |
| The task's **Time** tab | The entries on the task with their total, and Log Time with the task filled in |
| **Team Time** | Leads see their projects, administrators everyone. From and to, filters (person, project, billable), totals **by person** and **by project** (billable and in all), then the entries, 25 a page. Print is the timesheet for the filter |

Time shows as `h:mm` everywhere (it is whole minutes underneath).

### Billing (administrators only)

Billing is tables and label-and-value rows: no stacked cards, on a desktop or a phone (owner, 09/12/2026).

| Page | What it shows |
|---|---|
| **Invoices** | One **summary strip** (Outstanding, Overdue, Paid This Month: three cells side by side on a desktop; three label-and-value rows inside the same surface on a phone), filters (client, status, year) and a **table**. Desktop columns: Invoice (the number in monospace, or Draft), Client, Issued, Due, Status pill, Total, Balance (Draft grey, Issued blue, Part Paid amber, Paid green, Overdue red, Void red with the total struck through; an overdue due date and balance are red). Single-line rows. Phone: Invoice (the client in small text under it), Status, Total. A row opens the invoice's dialog. New Invoice (client, project or all, period) makes a draft. Print is the billing report |
| The **invoice's dialog** | The number and status pill, then **facts** in two columns on a desktop (one on a phone): client, project, period, issued, due, total, paid, balance, bill-to text and invoice e-mail. Then the **lines** table (description; time or fixed; quantity; rate or price; amount; subtotal, VAT and total), the **payments** table (date, method, reference, amount; a phone folds method and reference under the date) and the **History** table, newest first: created, issued, e-mailed (to which address), each payment recorded, voided, each with who and when |
| A **draft** | "Draft (no number yet)". Lines can be removed. **Add Time**, **Add Fixed Line**, **Preview** (the invoice printout marked DRAFT), **Issue** (confirms the number, total, date and due date and says it never changes after) and Delete Draft (releases its entries) |
| **Add Time** | One table: a **header row per person** (tick box, name with hours × rate, total time, amount) and that person's entries under it (tick box, date with task and note, time). Every entry is ticked; a person with no rate is named in red and no amount is shown |
| **Add Fixed Line** | Description, quantity, unit price |
| An **issued** invoice | The same, read only, with Record Payment (date, amount: the balance at most, method from a Static Table, reference), E-mail Invoice (confirms the address it goes to), Print, and Void (asks for a reason; a void invoice keeps its number, shows the reason, takes no payment and releases its entries). Remove a payment only with a reason |
| **Rates and Billing Details** | A **table of every client**: Client, Invoice E-mail, Client Rate (the rate in force today), Project and Person Rates (how many are in force), Changed (the start date of the client's latest rate); "Not set" for a client with no details or no client rate. Phone: Client and Client Rate. A row opens the client's dialog: the **bill-to text** and **invoice e-mail** as facts, and **every rate in one table with its history** (applies to, rate per hour, from, to, Current or Ended). **Edit Details** (Add Details when the client has none) and **Add Rate** (what it applies to, the hourly rate, valid from) |

The table-only list (`listView` with no `card`) and the summary strip are in `components.md`.

Money is right-aligned with the currency code, two decimals and thousands separators (`NGN 1,768,000.00`), in tabular
figures. It is whole kobo underneath.

### Static Tables and settings added

Payment Methods (Bank Transfer, Cheque, Cash, POS / Card). Settings groups **Time** (`time.edit_days`, 31) and **Billing**
(the currency, the VAT rate, payment terms in days, the invoice prefix, a default hourly rate, empty by default,
and the bank details printed on an invoice).

### The printouts (D4)

| Printout | For | Printed from | Layout | Data shape |
|---|---|---|---|---|
| `sprint-report` | A closed (or active) sprint on paper | The sprint's dialog, closed sprints on the backlog | Portrait | `ref` (the key prefix); `summary` (committed, done, carried over, completed %); `facts` (project, client, goal, lead, time logged, next sprint); `burn` and `burnLabels` (the burndown, drawn by the `burndown` helper); `done` (key, title, assignee, points, time) and `carried` (key, title, status, points, moved to) with totals |
| `timesheet` | One person's (or a team's) time for a period | My Time, Team Time | Portrait | `filters` (person, project, billable); `summary` (total, billable, not billable, days logged); `entries` grouped by day (project, task, note, billable, time) with a total; `byProject` (billable, not billable, total); signatures (staff, lead or administrator) |
| `invoice` | The invoice sent to the client | The invoice's dialog (Print, Preview, and the PDF that E-mail Invoice attaches) | Portrait | `ref` (the number, or DRAFT); `stamp` (DRAFT or VOID across every page) and `marking` (in the footer); `billTo`; `facts` (number, issued, due, status); `voidedOn` and `voidReason`; `lines` (no, description, quantity, rate or price, amount); `totals` (subtotal, tax, total, paid, balance) with `currency` and `taxLabel`; `payments`; `payTo` (bank details, reference); `note`; the optional `appendix` (the time billed, grouped by person, on a new page) |
| `billing-report` | What was invoiced, received and is owed | Invoices | Landscape | `filters` (client, status, from, to); `summary` (invoiced, received, outstanding, overdue); `invoices` (number, client, issued, due, status in colour, total, paid, balance; void struck through and left out of the totals); `aging` (not yet due, 1 to 30, 31 to 60, over 60 days); `unbilled` (billable time on no invoice, by client and project) |

The invoice has three samples: `invoice.sample.json` (issued, part paid, with the appendix),
`invoice.draft.sample.json` and `invoice.void.sample.json`. `render.js` now renders every `<name>.<variant>.sample.json`
too. The shared parts gained, additively: the `money` and `hours` cell kinds and helpers (integers in, never a float),
the `burndown` helper, and in `printout.css` the chart, the DRAFT and VOID stamp and the invoice's boxes and totals.
Nothing existing changed.

### Questions the plan did not answer (what the demo assumes)

1. **Days left** counts the end date. A sprint's dates are whole days; Complete may happen before the end date.
2. Points are whole numbers with no fixed scale (the demo uses 1, 2, 3, 5, 8).
3. **Committed** is what the sprint held at Start; tasks added later count in the sprint but not in Committed.
4. The week starts on **Monday**. A phone shows one day at a time.
5. **Stop** rounds up to the next whole minute and opens Log Time, unsaved: nothing is logged until the person saves.
6. Leads see Team Time for the projects they lead only; members see only My Time.
7. The **rate** for a time entry is the most specific one in force on the entry's date: the person's on the project,
   then the project's, then the client's, then the default rate setting. That is empty by default, so an entry with no
   rate stops Issue and is named.
8. Add Time takes every billable, uninvoiced entry of the client (or the project) in the invoice's period, grouped
   into one line per person, project and rate.
9. **VAT** is one rate for the company (0% until the owner sets it), shown on every invoice even at 0%.
10. **Overdue** is an issued invoice with a balance after its due date; **Part Paid** has a payment and a balance.
11. A payment can be no more than the balance; a wrong payment is removed with a reason (kept in the Audit Trail).
12. The invoice's bank details come from the Billing settings; the sample's are invented (`Example Bank Plc`,
    `0000000000`).
13. The billing report's aging is as at the day it is printed.
14. **An invoice's History** is shown newest first, as the Audit Trail and a deployment history are. It is drawn from
    the audit trail; the demo's entries are invented.
15. **Rates and Billing Details** lists every client, including one with no details yet ("Not set"). "Changed" is the
    latest start date among all of the client's rates (its own, its projects' and the people's).
16. **Layout rule** (owner, 09/12/2026): text never stretches vertically; on a phone a table keeps two or three
    columns and folds the rest under the main cell. `npm run layout:check` enforces it over this demo.

## The gaps closed (D5)

D5 measured the demo against the plan and the wave briefs and added what was missing. It adds files (`demo/00d`,
`25` to `27`, `35`, `55`, `86`, `88`) and edits the other demo files only where a list gains a button or a link; it does
not touch the files the palette and billing branch changed (`tokens.css`, `demo/01-kit.js`, `demo/85-billing.js`); the
follow-up of 10/12/2026 (`docs/reports/D5.md`) adds the two billing Export buttons to `85-billing.js` after that branch
merged.

### Imports (WP5)

**Administration → Imports** (`#admin/imports`; privileges `imports.clients`, `imports.projects`, `imports.servers`,
`add`; administrators only). It sits in Administration, not under Work, because it loads records for three modules and is
the administrators' alone, as Billing is: a Developer never sees it in the rail, and the page refuses a direct visit.

1. **Choose the type**: Clients, Projects or Servers. Each shows its template's columns, required or optional.
2. **Download Template** (Excel) and **Choose File**.
3. **Review**: every row is read first. Rows read, ready and problem rows are counted; problem rows are listed by
   row, field and problem (a duplicate, an unknown client, a bad date, an unknown status, a lead who is not a user, an
   end before a start); the ready rows are previewed. **Download** gives the problem rows as a file.
4. **Import N**: after a confirmation the ready rows go in one transaction. The **result** says how many were
   imported and how many left out, with a link to the list, and the file is already gone from the server.

Empty, loading and error states are the page's own: a data state with no file chosen shows an empty state with Choose File.

### Vault operations (WP7)

Three pages in the Vault's tabs, for administrators; **never a secret value on any of them**.

- **Import Passwords** (`#vault/import`; `imports.secrets`): 1 pick a **template** (VPS, cPanel, Database or Generic) and
  the file; 2 **map the columns**: each column of the spreadsheet to Label, Scope (named in the file), a template field,
  Notes or Ignore, with the matching names chosen for you; 3 **preview with every value masked**, the rows ready and the
  problem rows (an unknown scope, an empty label, an empty password, a duplicate label) by row and field; 4 **import**,
  then the **closing checklist**: change each imported password, delete the spreadsheet, delete the chat and e-mail
  copies. The checklist ticks and counts; it names each secret by its label only. The file is read in memory and never
  saved.
- **Restore Drill and Keys** (`#vault/operations`; `vault.operations`, `view` and `add`): the **drill history** (date,
  who, result Passed, Partly or Failed, notes) and **Record Drill** (date, who, result, notes: "never a password or a
  key"). A **banner** warns when the last drill is older than `vault.drill_days` (a new setting, 90) or none is
  recorded, and turns green with the next due date once a drill is recorded. The **key custodians** are the two
  administrators who each hold an offline copy: **names and dates only** (the date each took the copy and the date it
  was last checked), with a check recorded from the row. **Named and changed on the page** (owner, 17/12/2026):
  **Name Custodian** (the card's action while a copy has no holder) and **Change** on a row open one small dialog (the
  copy, an active administrator who does not hold the other copy, the day they took it; a new holder's last check
  starts again at Never), and a row whose holder is no longer an active administrator shows a warning to name a new
  one.

### The dashboard (WP12, redesigned by D6)

> **Redesigned at the end of the project (package D6).** The aim is a calm screen that does not "unsettle the eyes". The
> owner settled two points on 26/12/2026: Recent Deployments and Renewals stay side by side, five rows each with **View
> All**; the lists My Sprints and My Tasks Due Soon go, and the cards Active Sprints and My Open Tasks stand for them.

Three parts, each figure opening its filtered list (a `?filter=` on the page's address; the list shows a strip naming the
filter, with **Clear Filter**):

1. **Four main tiles**: Active Projects, Renewals Due, Deployments, Works Done. Four across, two across on a phone. The
   figures are never coloured; Renewals Due's small line turns amber when something is past its date.
2. **At a glance**: one row of small cards that scrolls sideways **in its own container** (the page never does). A phone
   swipes it and the next card peeks in; a desktop has two arrows and a fade at each edge that holds more, and neither when
   every card fits (the cards then share the width). A card is as wide as its text needs, so an amount is never cut off. **A card that needs attention comes first**, and only its icon and its
   small line are coloured: red for late work and money, amber for the rest. With nothing late the row is neutral.
   Everyone has My Open Tasks, Active Sprints and My Hours This Week; administrators also have the five below them.
3. **Recent Deployments** and **Renewals**, side by side from 1000 px and stacked below it, five rows each.

A tile, card or list shows only to a person who may open what it counts, so a **Developer has no administrators' card** and
no billing figure.

| Tile or card | Opens | Needs attention when |
|---|---|---|
| Active Projects | Projects, filtered to the Active category | |
| Renewals Due | Domains, due within 30 days (the strip links Servers, filtered the same way) | one is past its date |
| Deployments | Projects deployed in the last 7 days | |
| Works Done | Works Done | |
| My Open Tasks | My Tasks, open (the overdue ones included) | one is overdue |
| Active Sprints | Backlog and Sprints, the projects I belong to | |
| My Hours This Week | My Time | |
| Secrets Not Rotated | Vault, secrets older than the rotation setting (company secrets too) | there is one |
| Last Restore Drill | Restore Drill and Keys | a drill is due |
| Unbilled Hours | Team Time, billable and not on an invoice | |
| Outstanding Amount, Overdue Invoices | Invoices, outstanding or overdue | an invoice is overdue |

### The menu folds by itself (owner, 10/12/2026)

The 240 px menu left about 580 px at 820 px, which squeezed some 60 layouts. So **below 1000 px** the menu folds on its
own to the icon rail (66 px; the name shows as a tooltip), and the page keeps the rest. The phone layout (760 px and
below) is unchanged: it has no rail, only the bottom bar and the More sheet.

| Screen | The menu |
|---|---|
| 1000 px and wider | Open (240 px). The button left of search folds it to icons and unfolds it again; **the choice is remembered** in the browser |
| 761 to 999 px | An icon rail, whatever was chosen wider. The same button **opens the full menu over the page**: the rail keeps its 66 px in the row, so the page neither moves nor squeezes. A choice of page, **Esc**, a click on the page behind or the button again closes it. This opening is **not remembered**: the next visit starts folded |
| 760 px and below | The phone's header, bottom bar and More sheet |

Why 1000 px: the open menu leaves the page 760 px there, the width at which the phone layout takes over, so no desktop
layout is ever asked to work in less than the phone's own limit; 1024 px (an iPad on its side, a small laptop) keeps the
open menu, and 820 px (an iPad upright) gets the folded one. Auto-fold never fights the person: it is only the starting
state below 1000 px, and their own toggle always works. Resizing across 1000 px redraws the menu in the state that width
calls for and closes an opened one. The demo's own bar (the tag, Phone Preview's label) shortens below 1100 px so the
search keeps its room. `npm run layout:check` runs 820 and 1024 px and checks the fold, the opening over the page and Esc.

### Exports (WP12)

An **Export** button on every list the brief names: Projects and Works Done (already there), **Clients, Servers,
Domains**, a project's **Environments** tab, **Tasks** (the board, list and My Tasks headers), **My Time** and **Team
Time**. It opens one small dialog (a sheet on a phone): **Excel (.xlsx)** or **CSV (.csv)**, the rows "as filtered" (every
page, not the 25 on screen), the columns named, and the note that an export is the list's own query and never holds a
secret. **Invoices and Payments** exports are for administrators and sit on the Invoices page, in the header beside
Print: **Export** (the invoices: number, client, project, status, issued, due, total, paid, balance) and **Export
Payments** (every payment of the invoices the list holds: invoice, date, amount, method, reference). The dialog is the
same (`demo/27-exports.js`), and a Developer, who never sees Billing, is refused a billing export.

### The e-mails (Show → E-mails the System Sends, `#emails`)

A page that is not part of the app: every message the system sends, as the recipient sees it, with who gets it, when and
how often. **Plain HTML that works in a mail client**: one 600 px column, tables for layout, no script, no web font, no
background image, one hosted logo, a text part beside the HTML. (The real templates use inline styles with the
palette's values, since a mail client reads no tokens; the demo draws the same structure with its token classes.)

| Message | To | Sent |
|---|---|---|
| Forgot Password code | the account | on request; the code is in the body, never the subject |
| Task assigned | the assignee | after the change is saved |
| Mentioned in a comment | the person mentioned | after the comment is saved |
| Tasks due and overdue | each person with some | daily job `tasks.due`, once a day |
| Renewal in 30 days, in 7 days | administrators and the project leads | daily job `hosting.renewals`, once per item and day |
| Invoice became overdue | administrators only | daily job `billing.overdue` |
| The daily jobs ran | administrators | daily job `system.heartbeat` |
| Invoice | the client's billing address | an administrator's E-mail Invoice, with the PDF |

**A secret, a password or a code is never in a subject line**, and no message carries a vault value.

### The two journeys

Both were walked end to end, as an administrator and as a developer, at 1440 and 390 px; every step now leads to the next.

1. **A project**: New Project (made in memory, and the demo lands on its Members tab with a **Set Up This Project**
   strip that ticks) → Add Member → Add Environment → Log Deployment → Add Secret on the environment (only its label
   and type are kept; a typed value is never read) → Reveal with re-authentication, recorded as a reveal → Grant Access →
   **Offboarding Report**, reached from the grants card and from Remove Member, which offers it and opens it for that
   person. A Developer has no billing and no offboarding link, and ends at the reveal.
2. **A task**: New Task (opens its dialog) → **Work on This Task**: Move to Sprint, Start Timer, Log Time → the timer on
   My Time and in the top bar → Stop opens Log Time with the task → Team Time, with a note that billable time is not on
   an invoice and **Draft an Invoice** (administrators) → the draft takes that time, one line per person, project and
   rate → Issue (a real number) → Record Payment → the invoice is Part Paid in the list.

### Ctrl K

Search finds an **environment by its URL** and a **server by its IP** (or name), and a server's result says what runs on
it. Two characters at least. It never finds a secret.

### Questions the plan did not answer (what the demo assumes)

1. **Where Imports live**: Administration, as one page with a type chooser, rather than a button on each list, so the
   template, the review and the result are one pattern in one place. Importing passwords is in the Vault, because its
   closing checklist is the vault's.
2. **Privilege names**: `imports.clients`, `imports.projects`, `imports.servers`, `imports.secrets` (each `add`, from the
   WP5 and WP7 briefs) and `vault.operations` (`view`, `add`) for the drill and the custodians, which the brief does not
   name. None is granted to the Developer role.
3. **An import reads the whole file first** and imports only the ready rows; a problem row never blocks the rest, and
   nothing is saved until Import is confirmed. A file is limited to 5 MB (a placeholder).
4. **A secret import has one template per file**, and a column the template lacks is Ignored. A duplicate label in one
   scope is a problem row.
5. **The restore drill's warning age is a setting**, `vault.drill_days`, 90 (the plan says quarterly); the demo shows
   the warning on the day it is built. A drill's result is Passed, Partly or Failed.
6. **The custodians' page records a check**: a date a custodian confirmed the copy, beside the date it was taken. The
   brief says "names and dates only" and a check is a date; where the copies are kept stays in the runbook.
7. **My sprints**: an administrator reaches every project, so the tile counts every active sprint; a developer's are the
   projects they lead or belong to.
8. **Renewals due** counts domains, hand-renewed SSL and servers due in 30 days or already past.
9. **A tile's filter** is a `?filter=` on the page: the lists the dashboard opens show the filter and let the person
   clear it. On the invoices page the demo cuts the rows after drawing them (`demo/26-filters.js`), because that file is
   another branch's; the built page applies the filter in its query.
10. **My hours this week** is Monday to Sunday, as My Time; **Billable, Not Invoiced** is every billable entry on no
    invoice, whatever its date.
11. **An export is the list's query**, every page, by the same rules that show the list: a developer's export holds what
    their list holds. Excel and CSV share the columns named in the dialog.
12. **E-mails**: sent from `ois@hicad.example` (the cPanel mailbox) except an invoice, which goes from the company
    mailbox to the client's billing address. The due-tasks e-mail goes only on days a person has something overdue or due
    within 2 days; a renewal reminder goes once per item and day, to the administrators and the leads of the projects
    served. The code in the Forgot Password message is invented in the demo.
13. **Remove Member** offers the Offboarding Report to an administrator; a lead who is not an administrator is told to
    ask one.
14. **The timer** is one for the whole demo and moves to whoever starts it; Start Timer on a task names it. A reload
    forgets what the journeys made.
15. **Two demo tasks are late** (WHP-13, OIS-3), so the overdue tile and My Tasks show a late task to both roles.

