# WP4 report

- Package: WP4 Servers, environments, deployments, domains
- Branch: hosting
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 14/12/2026

## Built (against the brief, item by item)

- **1, tables** (block `04`): `20261210_040001_create_servers_environments.sql` (`servers`, `environments`,
  `deployments`) and `20261210_040002_create_domains_reminders.sql` (`domains`, `domain_environments`,
  `reminders_sent`). Every link has its foreign key (the Static Tables' in-use check now sees environment types and
  deployment statuses in use). No procedures, triggers or views. Deployments are append-only: the repo has an insert and
  nothing that updates or deletes one, and no route changes one.
- **2, environments** on the project's record (`projects.environments`): the **Environments and Deployments** tab, one
  card per environment (type, a Production pill, lifecycle, URL, server, the history newest first with the last one
  marked); **Add Environment** (an administrator or a lead, as the demo); **Edit** and **decommission** (choosing
  Decommissioned asks first); **Log Deployment** in one click, prefilled (now, Succeeded) and deployed by the person
  signed in, for the project's members, leads and administrators, on active environments only. The latest deployment
  shows on each environment, in **Where It Runs** on the Overview and in the Set Up strip ("Add an environment", "Log a
  deployment").
- **3, servers** (`hosting.servers`): the list (10 a page; name and address, provider and OS, What Runs Here with the
  projects, the renewal pill; search), the record (details, the domains pointing here, What Runs Here with each project's
  avatar, URL, last deployment, type and lifecycle), New Server and Edit (the demo's dialog with its vault note), and
  Delete, refused while an environment names the server (409 `SERVER_IN_USE`, 409 `SERVER_HAS_HISTORY`).
- **4, domains** (`hosting.domains`): the list (soonest first, 10 a page; the domain expiry pill and the SSL pill at 30
  and 7 days, "Automatic" without a hand-renewed certificate, how many environments use it; the legend; search and the
  Expires filter), the domain's dialog (registrar, expiry, auto-renew, SSL, linked environments as links to their
  projects' tab), **Mark Renewed**, New and Edit Domain with its linked environments, and **Delete** (administrators;
  the owner's request, 14/12/2026). The environments and deployment
  lists are 10 a page; a deployment's "deployed by" is drawn with the shared avatar.
- **5, renewal reminders**: the daily job `hosting.renewals` (`hosting.jobs.js`) e-mails the active administrators and
  the leads of the projects concerned when a domain, a hand-renewed certificate or a server is 30 and 7 days from its
  date, one message per person and threshold (D5's e-mails). A `reminders_sent` row per item, due date and threshold
  keeps it to once.
- **6, printouts** (`hosting.printouts.js`): Print on a server's record (`server-sheet`), the **Renewals Report** on
  Servers and Domains (`renewals-report`, the next 90 days by default, expired items always), and the environments
  section of the `project-sheet` (each environment with its last deployment; decommissioned ones struck through).
- **7, seeds**: `005_hosting.sql` (the Developer's grants and the two reminder settings) and `demo/005_hosting.sql`
  (five servers, eight environments on six projects, two of them decommissioned, eight deployments, five domains: one
  due in 5 days, one in 24 with its SSL renewed by hand in 40, one expired). The dates count from the day the seed runs.
- **8, documents**: README.md (*What it does*, the demo data) and CONVENTIONS.md (a new *Hosting (WP4)* section; the
  settings list).
- **Check**: `tests/e2e/hosting-walkthrough.js`, as the brief lists (see *Checks*: not run on this machine).

## Decisions taken where the brief and the design were silent

- **Screen ids and grants**: `hosting.servers` (view, add, edit, delete), `hosting.domains` (view, add, edit, delete),
  `projects.environments` (view, add, edit; the brief's name) and `hosting.deployments` (add; the demo's catalogue). The
  Developer role has the three views, `projects.environments` add and edit, and `hosting.deployments` add (the demo's
  Developer grants, plus what a lead needs to add an environment); the service then allows only an administrator or the
  lead.
- **Who adds and changes an environment**: an administrator or one of the project's leads (the demo shows Add
  Environment to `canManageProject`). Who logs a deployment: the project's members, leads and administrators (the
  brief).
- **A deployment** is on an active environment only (the demo hides Log Deployment on a decommissioned one), any active
  deployment status, never in the future (10 minutes' grace for a clock that runs fast). The time is typed
  `dd/mm/yyyy hh:mm` in the browser's own time and stored in UTC; printouts write it in `system.time_zone`.
- **An environment's URL** starts with http:// or https:// (the demo's check) and is unique within its project.
- **Deleting a server** is refused while any environment names it: an active one (the brief), and also a decommissioned
  one, since its history keeps the server (the foreign key would refuse it anyway). The message says which.
- **What Runs Here** on the server's record lists every environment on it, decommissioned ones with their pill (the
  demo); the list's count and the reminders count the active ones (the brief's "every active environment").
- **Mark Renewed** moves the domain's expiry one year on, after a confirmation that names the new date; any other date
  is Edit's. The SSL date is changed through Edit.
- **A domain's name** is kept in lower case, without a scheme, a path or a trailing dot, and is unique.
- **Deleting a domain** removes its record from the app, never the domain at its registrar: for a domain given up or
  recorded by mistake. Its environment links and its `reminders_sent` rows go with it (the foreign keys cascade); the
  audit trail keeps what it was. Administrators only (`hosting.domains` delete, not granted to the Developer role), after
  a confirmation. Not refused while environments use it: the confirmation says how many it is unlinked from.
- **The reminders**: an item gets the reminder for the smallest threshold at or above its days left (an item added 5
  days before its date gets the 7-day one, not a late 30-day one); an expired item is not reminded (the report and the
  pills show it); items reaching the same threshold go in one message per person (D5: "and 1 more"); a domain's leads
  are found through the active environments it serves, a server's through its active environments. A `reminders_sent`
  row is written (and audited, actor `SYSTEM`) only once a message about the item went out, so an item nobody could be
  told about is tried again the next day; when no reminder at all could be sent, the job fails so the cron's own e-mail
  says so.
- **The reminder e-mail** is built in `hosting.jobs.js` (the jobs loader's own file for a module), as `auth.mail.js`
  builds the Forgot Password e-mail: plain HTML with the light palette's values inline (a mail client reads no tokens)
  and a text part. It never holds a secret.
- **The Renewals Report** is the same report from Servers and Domains; on Domains it takes the Expires filter's window
  (7 or 30 days; Expired prints what is past) and 90 days otherwise.
- **"Used by"**: the Domains list counts every environment linked to the domain (the demo's count); the report and the
  e-mails name the active ones.
- **The Activity tab** words the new rows: "added the environment Live (https://...)", "decommissioned the environment
  ...", "made the environment ... active again", "changed the environment ...", "logged a deployment to Live: v1.2.0
  (Succeeded)".
- **Where a project's environment links**: a domain's dialog and a server's What Runs Here open the project's
  Environments tab; a server's domains open the domain on the Domains page (`#domains?open=<id>`).

## Rule changes

- `docs/waves/wave-2-projects-and-hosting.md`, WP4 item 5 ("`hosting.reminder_days`, a setting") and the demo's one
  Settings row "30 and 7 days before": the reminder days are **two** whole-number settings, `hosting.reminder_days` (30,
  the first reminder) and `hosting.reminder_days_final` (7, the second), with the rule that the first is more days than
  the second. Why: the settings engine (WP2, `settings.groups.js` and `settings.service.js`) holds whole numbers and time
  zones only; one setting holding "30 and 7" would need a new kind of setting in WP2's shared code. Owner approved: no
  (stated here for the owner to accept or refuse). The commit carrying a `Rule change:` line: the work commit.

## Not in the demo

- **Edit Environment** (a pencil on each environment's card) and **decommissioning** through its Lifecycle, with a
  confirmation; the demo has Add Environment only. Why: the brief's item 2 ("add, edit, decommission (a confirmation)").
- **Delete** in a domain's dialog (administrators), after a confirmation. Why: the owner asked for it (14/12/2026); the
  brief does not call for it and the demo's dialog has none (its privilege catalogue lists `hosting.domains` delete).
- **Delete** in the Edit Server dialog (administrators). Why: the brief's item 3 ("A server with active environments
  cannot be deleted").
- **Mark Renewed** asks first and names the new date (the demo's button only shows a toast). Why: the design's own note
  (*Questions the plan did not answer*, 10: "a shortcut to set the next expiry") made usable; a change of date is
  confirmed.
- **Linked Environments** in the domain dialog are chips to pick several (the demo's form has one select). Why: the
  brief's `domain_environments` and the design's note 9 ("A domain may be linked to several environments").
- **10 rows a page** on Servers, Domains, a project's environments and each environment's history, each with a pager (the
  demo draws everything). Why: owner decision, 10/12/2026.
- **The person's avatar** beside each deployment's "deployed by", and **the project's avatar** on each row of a server's
  What Runs Here. Why: photos and logos replace avatars everywhere (owner, 10/12/2026); the brief's item 4.
- **Domains Pointing Here** in a server's Details (the demo's server sheet has it; its screen does not). Why: the same
  data as the sheet, and the way to reach a domain from its server.
- **The Settings page** shows two Hosting rows (the first and the second reminder) instead of one "30 and 7". Why: see
  *Rule changes*.
- **The legend and the reminder notes** say the reminders go to the administrators **and the projects' leads** (the
  demo's legend says administrators). Why: the brief's item 5.
- **An environment's notes** show under its card's head when it has some (the demo's add form takes notes but the card
  does not show them).
- **Not built, although the demo shows it**: the Export buttons (WP12's, *Exports*) and a server's Secrets card (WP6's).

## Checks

- `tests/e2e/hosting-walkthrough.js`: **not run** here. The machine this was written on has no MySQL server or Chromium
  for Playwright, so no walkthrough (new or existing) was run, no migration or seed ran against a database, and no PDF
  was rendered. They must be run on a fresh database before the branch is inspected (CI runs them on push).
- What was checked here: every new and changed file parses (`node --check`); the module loads, mounts, and every route
  carries its privilege (the loader's own check); the privilege catalogue and the daily jobs list include the new ones;
  every import of the new screens resolves; the reminder job's logic was run against stubbed data (thresholds, one
  message per person and threshold, expired items skipped, nothing sent twice, a second run the next day sending only
  what newly crossed a threshold).
- `npm run checks`: colours, `choices.js`, files, secrets (on the committed branch: run it again after the commit) and
  design passed; the commit-message check runs in CI. `npm run css:build` and `npm run icons:build` were run (three Lucide
  icons added: rocket, clock, calendar-check).
- CI: not seen; to be read on the branch's last push.
- Screens looked at: none in a browser (see above). The walkthrough checks every page and its main dialog at 1440 and
  390 px, light and dark, with the layout rules.

## Not verified

- Everything that needs MySQL and a browser: the migrations and seeds, every walkthrough, the three printouts, the
  screens at 1440 and 390 px in both themes, and the reminder e-mails as written by the mail module.

## Files outside the package's own module

- `src/modules/projects/projects.repo.js`: the Activity tab's query reads `environments` and `deployments` rows too (as
  WP3's report asks).
- `src/modules/projects/projects.service.js`: `describe` words those rows.
- `src/modules/projects/projects.printouts.js`: the project sheet's environments section is filled from
  `hosting.printouts.js` (`environmentsSection`).
- `public/js/sections/project-record.js`: the Environments and Deployments tab, Where It Runs and the Set Up strip's two
  steps, drawn by the new `project-environments.js`.
- `src/modules/settings/settings.groups.js`: the Hosting group (the two reminder settings).
- `public/js/core/nav.js`: Servers and Domains are no longer "soon"; their three pages.
- `scripts/build-icons.js`, `public/assets/icons.svg`: rocket, clock, calendar-check.
- `public/css/output.css`: rebuilt.
- `README.md`, `CONVENTIONS.md`: the WP4 sections above.

## For the next packages

- **WP5**: a server's IP or panel URL is `servers.address`, an environment's URL `environments.url`, a domain's name
  `domains.name`; a server's result can say what runs on it with `hosting.service.getServer(id).runs` (or the repo's
  `serverEnvironments`). An environment in a response is `{ id, project: projectDto, type, url, server, lifecycle }`.
- **WP6**: a server's secrets are scoped by `servers.id`, an environment's by `environments.id`; production is
  `ref_environment_type.is_production` through `environments.environment_type_id`; the server leads rule ("leads of
  projects with an environment on that server") can read `environments` by `server_id` (active ones). The server's
  record has room for the Secrets card under What Runs Here, and the Set Up strip for its last two steps.
- **WP7**: `servers` (Imports, Servers) takes name, provider, address, OS, renewal date and notes; a name is unique.
- **WP12**: Renewals Due can count `hosting.service.renewalRows({ within: 30 })` (domains, hand-renewed SSL and servers,
  expired included); Deployments in 7 days reads `deployments.deployed_at`. The Export buttons on Servers, Domains and a
  project's Environments tab use the same filters as `listServers`, `listDomains` and `listEnvironments`.
