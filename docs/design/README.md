# The design (approved look and pages)

`docs/design/demo.html` is the Office Internal System's design demo: one file that opens offline in any browser,
built by `npm run demo:build` from `demo-src.html`, the scripts in `demo/` and the palette in `tokens.css`. A build
package makes its screens match it; anything the demo lacks is raised in the package's report, not invented
(`docs/waves/README.md`, *Design first*). `components.md` names the kit part each page uses.

Everything in the demo is invented, and nothing is saved: Save, Delete and the like close the dialog and show a
toast.

## Using the demo

- It opens on **Sign In**. The three demo accounts fill the form: `adaeze` (Administrator), `ifeoma` (Developer) and
  `chidi` (an account at its first sign-in). Any password works; `wrong` shows the error. On the 2FA step any code
  works except `000000`.
- The **demo bar** (desktop top bar, right) is not part of the app:
  - **As Administrator / As Developer** switches who is signed in: the rail, buttons and tabs follow the role.
  - **Data** cycles a page's data through Normal, Empty, Loading and Error.
  - **Show** opens what is not a page: sign in and its other steps, first sign-in, Forgot Password, the session lock,
    the offline and update banners, the offline page, the guide's panel and the toasts.
  - **Phone Preview** opens the page in a 390 px frame.
- The **theme** button (sun or moon) switches light and dark, as the app's does. The device's setting decides until
  someone chooses.
- On a desktop, **Ctrl K** opens search and **Ctrl H** opens the guide's panel beside the page.

## The look (D1)

### The palette: "HICAD Teal"

Drawn from the company logo's teal, `#176b88`, as CIRERMS's tokens in `tokens.css`. Light mode is "Cool Paper" (an
off-white `#f8fafa` with teal-cast ink); dark mode is "Deep Water" (dark teal surfaces, never black). Every text pair
is WCAG AA or better, with its ratio written beside it in `tokens.css`.

| Role | Light | Dark | Notes |
|---|---|---|---|
| Primary (Save, Add, Sign In) | `#176b88`, text `#f8fafa` 5.74:1 | `#4fb3d6`, dark text 7.80:1 | The logo teal |
| Secondary (Print, Export) | `#3a5560` 7.57:1 | `#8fb3c0` 8.36:1 | A slate teal, so Print never competes with Save |
| Destructive | `#b93838` 5.44:1 | `#e46d6d` 5.98:1 | Delete, Wipe, Reset 2FA |
| Sidebar | `#0f4a5f` to `#0a3443` | `#0a1d24` to `#06141a` | Deep teal; its labels 5.57:1 and 7.80:1 |
| Text on surfaces | `#142a33` 14.23:1 | `#e6eef0` 13.90:1 | Muted text 6.13:1 and 7.52:1 |
| Status | success, warning, info, error on soft fills, 5.89:1 to 6.28:1 | 6.57:1 to 8.45:1 | Pills, banners, notes |

No white anywhere, and no colour outside the tokens. A lookup row's `color` is one of the token names `success`,
`warning`, `info`, `error`, `brand` and `muted`, picked from swatches in Static Tables.

The brief asked for two palettes if no brand colours were given. The owner gave the logo, so there is one palette,
from its teal. A second can still be drawn if the owner wants a comparison.

### The mark

`assets/logo.svg`: the logo's framed box around the initials **OIS**, off-white on the HICAD teal in a rounded
square, so it reads on the light pages and on the dark teal sidebar alike. The HICAD logo itself is the company's
and is not changed. The mark is the system's. The sign-in page shows the mark with "Office Internal System".

### Adopting the look (the package after approval)

Once the owner approves:
- copy the two blocks of `tokens.css` into `public/css/input.css` in place of S0's neutral values;
- copy `assets/logo.svg` to `public/assets/logo.svg`;
- run `npm run css:build`.

The mark's two colours are the only literal colours outside `input.css`. C1's colour check should allow
`public/assets/logo.svg` as it allows the manifest.

## The shell

- **Rail** (desktop): the mark and name, then the areas:
  - **Work**: Dashboard, Projects, Clients, Works Done, Tasks;
  - **Hosting**: Servers, Domains;
  - **Vault**;
  - **Administration**: Users, Roles, Audit Trail, Static Tables, Settings.

  A module another package designs shows a **Soon** pill (Tasks and Vault: D2). A role sees only the modules it may
  open; a Developer has no Administration group. The account at the foot opens the account menu. The rail folds to
  icons (the button left of search).
- **Top bar**: fold, then **search** (Ctrl K) across screens and records (projects, clients, repos, URLs, domains,
  server IPs; WP5 makes the record search real), then light and dark.
- **Phone** (760 px and below): a header with the mark or a back arrow, the page title, search and the account. The
  bottom bar has Home, Projects, Tasks, Vault and **More**, a sheet of every module as tiles. **New Project** floats
  bottom right on the projects list.
- **Module tabs**: a strip under the top bar on desktop, chips on a phone. Only Static Tables has several pages in
  D1's scope.
- **Account menu**: Change Password, Lock Screen; Dark or Light Mode, User Guide, Download App (X1); Sign Out.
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
- **The update banner**: teal, across the top: "A new version is ready", with Reload and Later. The app never reloads
  itself.
- **The offline page** (`offline.html`): the mark, "You Are Offline" and Try Again.
- **The guide's Ctrl+H panel** (desktop): the chapter for the page in view beside it, with a search and Open Full
  Guide. On a phone the guide is a page.
- **Back to Guide**: a chip at the bottom of a page opened from the guide.
- **The dashboard** shows where WP12's tiles sit (active projects, renewals due, recent deployments, works done) in
  D1's look. WP12 designs the tiles themselves.

## Questions the plan did not answer (what the demo assumes)

1. **The palette**: one, from the HICAD logo's teal (the owner sent the logo as guidance).
2. **The mark**: an OIS mark of our own echoing the logo's framed box. The HICAD logo is not used inside the app.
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

### The house style

- **Header**:
  - the mark, "HICAD SYSTEMS LIMITED" and "Office Internal System";
  - a reference at the right where there is one (FLT, SRV-2);
  - the title in deep teal, a subtitle, and the **filters** as "Label: value" ("All" when not set);
  - a teal rule under it.
- **Facts**: label and value on one row with a hairline, two or three columns; "N/A" when empty.
- **Summary strip**: totals between two teal rules; red for what is overdue or must change, amber for what is due soon.
- **Tables**:
  - the teal header band repeats on every page, rows never split, and rows are striped;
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
