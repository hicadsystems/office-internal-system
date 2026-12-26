# Office Internal System Plan

Revision 2 | 03/12/2026 | Hosting and stack decisions added

> **About this file.** This is Revision 2 of the plan, converted from its PDF without changing its content, followed by
> the status of every package (kept by the administrator). Decisions taken since Revision 2 are recorded in
> `CONVENTIONS.md`, *Changes from the plan*; **where this plan and `CONVENTIONS.md` differ, `CONVENTIONS.md` wins.**
> In short, since Revision 2:
> - CIRERMS is the standard for every job: integer keys instead of UUID v7, roles and privileges as tables, vanilla
>   JS instead of Preact, the CIRERMS migrator instead of Knex, one audit trail read two ways.
> - Tasks are built in-house (the section 9 and 10 decision point is closed).
> - Also in scope: CI, printouts, Forgot Password, the installable app, the user guide, the technical handbook, and
>   sprints, time tracking and billing (the section 10 assumption "a task board is enough" no longer holds).

## Summary

The system tracks projects from start to delivery, the tasks inside them, where each one runs, and the credentials
to reach it. It also covers lookup lists, login and roles. This revision records the stack, hosting and scope
decisions, and changes the plan where shared cPanel hosting affects it.

## Decisions made

| Question | Decision |
|---|---|
| Tech stack | HTML/CSS/JS single-page app, Express (Node.js) API, MySQL. |
| Hosting | Shared cPanel for now. A VPS is possible later, so the system is built to move. |
| Vault | Built in-house, with the full feature set from the start, so a later migration needs no vault rework. |
| Users | Developers only. Global roles in use: Admin and Dev. Viewer stays defined in code but unused. |
| Project roles | Lead and member. The per-project viewer role is dropped. |
| 2FA | Required for every user, from the first release. The app is publicly reachable on shared hosting, so it cannot wait for the vault phase. |
| Works done | A view of projects in the Completed category, not a separate tracker. |
| Lookups | One table per lookup list, not one generic table. |
| Build order | Phase 0 deployed skeleton, then foundation, projects, vault, tasks, polish. |

## 1. Shared cPanel: what it changes

**The core limit.** On shared hosting the provider can in principle read your files and environment variables,
including the vault's master encryption key. The vault's encryption protects against a database leak or a stolen
backup of the database alone. It does not protect against the host. This is an accepted risk until the system moves
to a server you control, and it should be written down as one.

| Concern | Why it matters | Response in this plan |
|---|---|---|
| Public by default | The login page is reachable by anyone on the internet. | IP allowlist (cPanel IP blocker or .htaccess) or Cloudflare Access in front of the app, if your host allows it. In any case: 2FA for every user, login rate limits, account lockout, strict CSP. |
| Host can read the key | Provider staff and server admins sit outside your control. | Accepted until a VPS. Rotate the master key and high-value credentials after any move (section 2). |
| cPanel backups include the home directory | The key could end up inside a backup next to the database dump. | Keep the key outside paths cPanel backs up where the host allows it, and check what its backups include. Keep offline copies of the key, held by two admins. Never store key and database dump together. |
| No persistent workers | Passenger may restart or stop the Node process. | No job queue. A daily cron job runs a script that sends reminders. |
| Native modules often fail to build | argon2 and similar modules need compiling. | Use Node's built-in crypto.scrypt or the pure-JS bcryptjs. AES-256-GCM is built into Node. |
| Unpredictable restarts | In-memory sessions would log everyone out. | Sessions stored in MySQL. |
| Database privileges | cPanel MySQL users get full rights on their database, so an insert-only audit table cannot be enforced in the database. | Enforce append-only audit in code now. Add database-level restriction after migration. |

## 2. Building the vault so it can move

The vault is built in full now. These rules keep it independent of cPanel, so moving to a VPS is a deployment task
and not a rewrite.

- **One key provider.** All code gets the master key through a single function. Today it reads an environment
  variable or a key file. Later it can call a secrets manager. Nothing else in the code knows where the key lives.
- **Key versions from day one.** Each secret stores the version of the key that encrypted it. A built-and-tested
  rotation script re-encrypts every secret to a new key version.
- **No host-specific code.** Paths, database credentials and the key location all come from configuration. No
  cPanel-only features in the application.
- **Restore drill.** Before the vault holds real data, restore an encrypted backup plus the key onto a clean
  environment and confirm that secrets reveal correctly. Repeat it every quarter.
- **Migration runbook.** Write it during phase 3: move the database and code, rotate the master key on the new host,
  then rotate the most sensitive credentials that lived on shared hosting, because the old host had the key.

## 3. Core model

A project is one record from start to delivery, so nothing is copied between a work tracker and a works-done
tracker. A task is a unit of work inside a project. Works done is the list of projects in the Completed category,
sorted by completed_at.

- **A finished project can still have a running site.** Environments have their own lifecycle (active /
  decommissioned), so marking a project Completed hides nothing.
- **Small fixes are tasks** on the existing project, and its status does not change. A new contract or phase is a
  new project, linked to the old one.
- **Legacy stubs.** If an old system was never in your records, create a stub project with the Legacy status. Its
  repo and URL go in the normal repo and environment tables. Legacy is its own status category, and reports ignore
  it.
- **Completion dates.** completed_at is set when the status enters Completed and cleared on reopen. The activity log
  keeps the first completion date.

## 4. Entities

| Entity | What it holds | Main fields |
|---|---|---|
| Clients | Companies you build for | name, contact persons, notes |
| Projects | One deliverable | name, client, project type, engagement type, status, description, start date, end date, completed_at, task key prefix |
| Project links | How projects relate | from project, to project, link type (replaces / extends / migrated from), notes |
| Project members | Who works on a project | project, user, project role (lead / member) |
| Repos | Code repositories, several per project | project, URL, provider, label, default branch, primary flag |
| Project stack | Technologies a project uses | project, tech stack item |
| Servers | A VPS or hosting account that projects share | name, provider, IP or panel URL, OS, renewal date, notes |
| Environments | One row per environment per project | project, environment type, URL, server, lifecycle (active / decommissioned), notes |
| Deployments | Append-only deployment history | environment, commit or version, deployed at, deployed by, status, notes |
| Domains | Domain names and manually renewed certificates | domain, registrar, expiry date, auto-renew, SSL expiry (only if renewed by hand), linked environments |
| Tasks | Work items in a project | key (such as ACME-42), project, title, description, type, status, priority, assignee, reporter, due date, parent task |
| Task comments | Discussion on a task | task, author, body |
| Secrets | Vault entries | scope, secret type, label, encrypted value, key version, last_rotated_at |
| Secret grants | Explicit access to a secret or environment | secret or environment, user, granted by, optional expiry |

- **Environment type, lifecycle and last deployment are three separate things.** Type is live or staging. Lifecycle
  is active or decommissioned. Last deployment is the latest row in the deployments table. The environment page has
  a one-click "Log deployment" button so the history stays filled in. A CI webhook can add rows later.
- **Servers hold credentials once.** A server shared by five projects has one set of credentials in the vault,
  scoped to the server.

## 5. Lookup tables

Each lookup list gets its own table, so the database can reject a wrong value and each list can have its own
columns. If code makes decisions from a value, define it in code. If admins only add or rename labels, use a table.
Every lookup table has: id, code, label, color, sort_order, is_active, is_system.

| List | Where | Extra columns |
|---|---|---|
| Project statuses | Table | category: planned / active / on hold / completed / cancelled / legacy |
| Task statuses | Table | category: todo / in progress / done |
| Environment types | Table | is_production, used by vault access rules |
| Tech stack | Table | category: frontend / backend / database / hosting |
| Project types, engagement types, deployment statuses, task types, task priorities | Table | none |
| Status categories, roles | Code enum | not editable by admins |
| Secret types | Code enum | field template per type |

- **Never hard-delete a lookup value.** Deactivate it, so old records still display.
- **Logic reads the category, never the label.** Renaming a status or adding "In QA" breaks nothing.
- **is_system protects values the code depends on.** Only admins edit lookups, through one shared admin screen driven
  by a config list. Adding a lookup means one migration and one config line.

## 6. Users, roles and access

| Global role | Can do |
|---|---|
| Admin | Everything: users, lookups, every project, every secret, company secrets. |
| Dev | Sees projects and tasks, updates their own work, reaches secrets only through project membership. |
| Viewer (defined, unused) | Reserved for later. Reads projects and works done, no vault access. |

| Project role | Adds on that project |
|---|---|
| Lead | Production secrets as well as dev and staging secrets. |
| Member | Dev and staging secrets. Production only by explicit grant. |

- **Global role and project role are different things:** the global role says what someone can do in the system,
  and the project role says which secrets they can reach.
- **No self-signup.** Admins create accounts. Passwords must be changed on first login.
- Passwords hashed with scrypt or bcryptjs. Sessions stored in MySQL, with HttpOnly, Secure and SameSite=Strict
  cookies, and an expiry.
- **2FA (TOTP) for every user**, with recovery codes and an admin reset flow that is audit-logged. Keep at least two
  admin accounts so one lost device never locks everyone out.
- Users are deactivated, never deleted, so history keeps their name.

## 7. Password vault

### Encryption and keys

- Values encrypted in the application with AES-256-GCM. The database holds only ciphertext.
- The master key is never in the database. It is read through the key provider (section 2).
- Each secret stores a key version, so the master key can be rotated.
- The key is backed up separately from database backups, with offline copies held by two admins. Losing the key
  loses every secret.

### Structure

- **Typed templates, defined in code:** VPS (IP, port, user, password), cPanel (URL, user, password), Database
  (host, port, name, user, password), Generic (key/value pairs).
- **Scope:** a secret belongs to a project, an environment, a server or the company. Company secrets cover accounts
  tied to no project, such as your registrar, cloud root and app store developer accounts, and are admin-only by
  default.

### Access

| Who | Sees |
|---|---|
| Admin | All secrets. |
| Project lead | All of that project's secrets, production included. |
| Project member | That project's dev and staging secrets. Production only by explicit grant. |
| Server secrets | Admins, and leads of projects with an environment on that server. |

A production secret is one attached to an environment whose type has is_production set. Grants live in the
secret_grants table and can expire.

### Reveal, audit and offboarding

- Values are masked by default, and list responses never include them. A reveal fetches one value on demand.
- Before a reveal, the user re-enters their password or a 2FA code, valid for about 15 minutes. Reveal endpoints are
  rate-limited.
- Every reveal, create, edit and delete is written to the audit log: who, which secret, when. Logins and role changes
  are logged there too.
- Each secret records last_rotated_at.
- **Offboarding report:** when someone leaves, list every secret they revealed as a checklist of passwords to change.
- Deleting a secret wipes its encrypted value. The record stays for the audit trail.

### Keeping secrets out of everything else

- Secrets never appear in logs or error messages. Debug pages are off in production, and secret fields are scrubbed
  from error trackers and request logs.
- Strict Content-Security-Policy with no inline scripts, helmet on Express, and textContent instead of innerHTML. In
  a plain JS app, one unescaped field could otherwise steal a revealed secret.
- CSRF is covered by SameSite=Strict plus a custom header on JSON requests.
- **Import current passwords once, then change them** and delete the old spreadsheet and chat messages. Otherwise the
  vault is only a second copy of the exposure.

## 8. Technical conventions

| Area | Decision |
|---|---|
| IDs | UUID v7 generated in Node, stored as BINARY(16). |
| Task keys | Each project has a short prefix and a counter, so tasks read as ACME-42. |
| Authorship | created_at, updated_at, created_by, updated_by on every table. |
| Soft delete | deleted_at on projects and tasks. Secrets are the exception: deleting wipes the value. |
| Two logs | An activity trail on projects and tasks shows people what changed. A separate append-only audit log records vault access, logins and role changes. |
| Email | nodemailer through the cPanel SMTP mailbox. A daily cron script sends task due dates and 30-day and 7-day renewal reminders for domains, manual SSL and servers. Assignment and mention emails send directly from the request. |
| Migrations | Plain SQL files or Knex, run from the cPanel terminal. |
| Search | MySQL LIKE or FULLTEXT across projects, clients, repos, URLs, domains and server IPs, to answer "what runs on this server?" |
| Import | CSV import for clients, projects and servers, to load existing spreadsheets once. |
| Backups | Nightly mysqldump by cron, encrypted, copied off the server. The key is stored apart from it. |
| Front end | Plain JS works. Preact with htm needs no build step and cuts the repeated CRUD code. Decide in phase 0. |
| Libraries | express, helmet, express-rate-limit, mysql2, bcryptjs or crypto.scrypt, otplib, nodemailer, uuid (v7). |

## 9. Build order

| Phase | Contents |
|---|---|
| 0. Deployed skeleton | Before real features, put these on the actual cPanel account: a login page, one MySQL query, one session saved in MySQL, one cron job, one SMTP email, one AES-GCM encrypt and decrypt, and the key loaded from its intended location. Note the Node version, whether a terminal exists, cron frequency limits, SMTP limits, and what the cPanel backup includes. Then choose plain JS or Preact. |
| 1. Foundation | Auth, sessions, 2FA with recovery codes, user management, project membership, lookup tables and their admin screen, the cron email script, audit log. |
| 2. Projects | Clients, projects, project links, repos, stack, servers, environments, deployments, domains with renewal reminders, the works-done view, search, CSV import. |
| 3. Vault | Encryption and key provider, key versions and rotation script, templates, access rules and grants, re-auth, reveal, audit and offboarding report, one-time password import, restore drill, migration runbook. |
| 4. Tasks | Board and list, task keys, comments, assignments, filters, notifications. Decision point: build, or adopt Jira, Linear or Plane. |
| 5. Polish | Dashboards and exports. |

The vault comes before tasks because passwords kept in spreadsheets or chat are likely the biggest current risk, and
the vault only needs projects, environments and servers to exist. Tasks are the module existing tools already cover
well. Building them last costs nothing structurally.

## 10. Assumptions and open questions

### Assumptions

- A small team, under about 20 users, all developers.
- A task board is enough: no sprints, time tracking or billing.
- Clients are a simple entity with contact persons.
- A VPS may come later. Nothing in the design depends on cPanel except deployment.

### Still open

- **Access gate.** Can your host restrict the app by IP, or can you put Cloudflare Access in front? Phase 0 answers
  this. If neither works, the app is public and rests on 2FA, rate limits and lockout.
- **Interim vault policy.** Until a VPS exists, decide whether the highest-impact credentials (registrar account,
  cloud root accounts, app store accounts) go into the vault or stay in an offline store. The vault is built for them
  either way, so this is only a question of timing and risk appetite.
- **Key custodians.** Which two admins hold the offline copies of the master key?
- **Tasks.** Build or adopt, decided when phase 4 is reached.
- **Host limits.** Node version, terminal access, cron and SMTP limits. Phase 0 answers these.

---

## Package status

Kept by the administrator: updated when a package starts, reports, and is merged. The packages are described in
`docs/waves/`.

| Wave | Package | Branch | Status | Merged on |
|---|---|---|---|---|
| 0 | S0 Deployed skeleton | `skeleton` (built on `wave-zero`, with D1 to D4) | Done | 07/12/2026 (PR #2) |
| 0 | D1 Design: the look, the shell, accounts, Static Tables, projects and hosting | `design-foundation` | Done | 07/12/2026 (PR #2, branch `wave-zero`) |
| 0 | D2 Design: the vault and tasks | `design-vault-tasks` | Done | 07/12/2026 (PR #2, branch `wave-zero`) |
| 0 | D3 Design: the printouts | `design-printouts` | Done | 07/12/2026 (PR #2, branch `wave-zero`) |
| 0 | D4 Design: sprints, time and billing | `design-sprints-time-billing` | Done | 07/12/2026 (PR #2, branch `wave-zero`) |
| 0 | D5 Design: the demo's missing pages and flows | `design-gaps` | Done | 10/12/2026 (PRs #4 and #5) |
| 0 | Design standard: the demo is the standard for the live code | `design-standard` | Done | 10/12/2026 (PR #3) |
| 0 | Design touches: the account menu, the side menu's scroll place, the teal printouts | `design-touches` | Done | 10/12/2026 (PR #6) |
| 1 | WP1 Accounts and security | `accounts` | Done | 10/12/2026 (PR #8) |
| 1 | WP2 Static Tables, settings and backups | `static-tables` | Done | 10/12/2026 (PR #9) |
| 1 | C1 CI and the owner's deploy | `ci` | Done | 10/12/2026 (PR #10) |
| 1 | P1 Printouts | `printouts` | Done | 11/12/2026 (PR #11) |
| 2 | WP3 Clients and projects | `projects` | Done | 11/12/2026 (PR #12) |
| 2 | WP4 Servers, environments, deployments, domains | `hosting` | Done | 14/12/2026 (PR #13) |
| 2 | WP5 Search and imports | `search-import` | Done | 14/12/2026 (PR #14) |
| 3 | WP6 The vault | `vault` | Done | 17/12/2026 (PR #15) |
| 3 | WP7 Vault operations | `vault-ops` | Done | 17/12/2026 (PR #16) |
| 4 | WP8 Tasks | `tasks` | Done | 18/12/2026 (PR #17) |
| 4 | WP9 Sprints | `sprints` | Done | 18/12/2026 (PR #18) |
| 4 | WP10 Time tracking | `time-tracking` | Done | 20/12/2026 (PR #19) |
| 4 | WP11 Billing | `billing` | Done | 26/12/2026 (PR #20) |
| 5 | WP12 Dashboard and exports | `dashboard-exports` | Done | 26/12/2026 (PR #21) |
| 5 | X1 The installable app | `installable-app` | Done | 26/12/2026 (PR #22) |
| 6 | G1 The user guide | `user-guide` | Done | 26/12/2026 (PR #23) |
| 6 | G2 The user guide's chapters | `user-guide-content` | Done | 26/12/2026 (PR #24) |
| 6 | K1 The developer documents and the technical handbook | `docs-book` | Done | 26/12/2026 (PR #25) |
| 6 | D6 Dashboard redesign | `dashboard-redesign` | Done | 26/12/2026 (PR #26) |

**The demo build is finished and frozen (owner, 10/12/2026).** The design phase is closed: D1 to D5, the design standard
and the design touches are done, and `docs/design/demo.html`, the printout designs and `docs/design/tokens.css` are the
approved standard that nobody changes unless the owner asks. The packages are marked Done as the owner said on 10/12/2026. S0 and D1 to D4 were built on the `wave-zero` branch (not
`skeleton` and the other branch names above) and merged as pull request #2 on 07/12/2026; the design standard is #3,
D5 and its follow-ups #4 and #5, and the design touches #6, and `demo-freeze` #7, all on 10/12/2026.
