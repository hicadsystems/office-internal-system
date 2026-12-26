# Architecture

One Node.js process serves the browser's files and the API. MySQL holds the data. Files the database refers to are in `storage/`, outside the web root.

## How a request travels

```text
Browser     public/js/sections/<screen>.js
              api.get / post / put / del   (public/js/core/api.js adds the CSRF header)
   |
Express     src/app.js                        security headers, the CSRF check
   |
Middleware  src/middleware/auth.js            a valid, unlocked session?
            src/middleware/access.js          does the role hold this privilege?
   |
Module      <module>.routes.js                reads the request, sends the answer
            <module>.service.js               rules, record permissions, transactions, audit
            <module>.repo.js                  SQL
   |
MySQL
```

A refusal says how far the request got:

| Answer | Where it stopped |
|---|---|
| 403 `CSRF` | before anything else: a change without the app's header |
| 401, 423 `SESSION_LOCKED`, 403 `TWO_FACTOR_SETUP_REQUIRED` | the session |
| 403 `FORBIDDEN` | the privilege |
| 403 with another code, 409, 422 | the service's rules |
| 404 `Endpoint not found` | no route has that address |
| 500 | an unexpected fault; the server's log has the reason |

Answers have one shape:

```json
{ "data": [], "meta": { "page": 1, "pageSize": 10, "total": 0, "totalPages": 1 } }
```

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Check the highlighted fields.", "fields": { "title": "Enter a title." } } }
```

`meta` is only on lists, and `fields` only when a form was wrong.

## Start-up

`src/server.js`, in order:

1. Checks the vault key. Production refuses to start without one; development warns.
2. Checks the database, and stops if it cannot be reached.
3. Adds any new privileges from the modules' manifests, and gives them to the full-access roles.
4. Listens, and says where e-mail goes.

Loading `src/app.js` mounts every module. A route with no privilege check stops the server there. Nothing is scheduled at start-up.

## Modules

Each folder in `src/modules/` with a `<folder>.module.js` is mounted by itself. The three layers never mix: routes hold no rules, services see no `req` or `res`, repositories decide nothing. A module calls another through its service, never through its tables.

| Module | Holds |
|---|---|
| `auth`, `users`, `access`, `profile` | sign-in and 2FA, accounts, roles, photos |
| `projects` | clients, projects, members, links, repos, works done, logos |
| `hosting` | servers, environments, deployments, domains, renewals |
| `vault` | secrets, grants, reveal, offboarding, password import, the restore drill |
| `tasks`, `sprints`, `time` | the work, its planning and its hours |
| `billing` | rates, invoices, payments |
| `dashboard`, `search`, `imports` | figures, lookups and loads across the other modules |
| `tables`, `lookups`, `settings`, `audit` | the lists screens pick from, business values, the trail |
| `guide` | the user guide in the app and its PDF book |

## Who may do what

There are two questions, answered in two places:

1. **May this role open this screen, or use this action?** A privilege: `requirePrivilege('tasks.list', 'edit')`.
2. **May this person change this record?** A rule in the service. Membership of a project is read in one place only, `projectsService.roleOf(userId, projectId)`.

The screen hides what a person may not do, but only the server decides.

## The session

- Signing in takes a password, then a 2FA code. Only then is a row written to `user_sessions`. The cookie holds a signed token that names that row, so a session can be ended or locked from the server, and a restart signs nobody out.
- `requireAuth` reads the session, the account and its privileges on every request. A changed role or a deactivated account counts at once.
- The cookie is `HttpOnly` and `SameSite=Strict`, and `Secure` in production. There are no bearer tokens.
- **The limits survive a restart.** An account's lockout is on its row. The reveals of the last hour, and the refused sign-ins of an address, are counted from the audit trail. Only a failed unlock and a Forgot Password request are counted in the process's memory.

## The vault

Four files carry it. Read *The vault* in [CONVENTIONS.md](../../CONVENTIONS.md) before changing any of them.

| File | Its one job |
|---|---|
| `src/shared/crypto/key-provider.js` | The only code that knows where the master key is. It reads the file named by `VAULT_KEY_FILE`, and reads it again when it changes |
| `src/shared/crypto/aes-gcm.js` | The only code that encrypts and decrypts. Each value carries the version of the key that sealed it |
| `src/modules/vault/vault.access.js` | The only code that decides who reaches a secret |
| `src/modules/vault/vault.service.js` | Adding, revealing, editing, rotating, wiping, granting |

What happens when someone presses **Reveal**:

```text
POST /api/vault/secrets/:id/reveal
  a signed-in session, and the vault's view privilege
  password or 2FA code confirmed recently (vault.reauth_minutes)?   no: 403 REAUTH_REQUIRED
  under vault.reveals_per_hour?                                     no: 429 REVEAL_LIMIT
  vault.access.canSee(person, secret)?                              no: 403 NOT_ALLOWED
  decrypt, write the REVEAL audit row, answer with Cache-Control: no-store
```

A value leaves the server by that route and no other. It is never in a list, an export, a printout, an address, a log or the audit trail. People's 2FA secrets are sealed with the same key.

The database holds only sealed values, so a stolen database shows no secret. Whoever holds the key file and the database can read everything. That is why the two are kept apart ([Key custody](../runbooks/key-custody.md)).

## The audit trail

Every change calls `audit.record(tx, actor, {...})` inside its own transaction, so a change and its record are saved together or not at all. `src/shared/audit.js` drops any field named like a password, code, token or secret. Nothing updates or deletes a row. The **Activity** tabs on projects and tasks read the same rows in plain words.

## The daily jobs

The host may stop the process whenever it likes, so nothing relies on a timer. Cron runs `scripts/cron/daily.js` once a day. It loads `src/shared/jobs/system.jobs.js` and each module's `<module>.jobs.js`, and runs each job in its own transaction.

| Job | Does |
|---|---|
| `system.heartbeat` | Tells the administrators the daily jobs ran. **If this e-mail stops, cron has stopped** |
| `hosting.renewals` | Reminds about domains, certificates and servers due to renew |
| `tasks.due` | E-mails each person their tasks overdue and due tomorrow |
| `sprints.snapshot` | Records each active sprint's day, for its burndown |
| `billing.overdue` | Tells the administrators which invoices became overdue |
| `vault.drill-reminder` | On Mondays, while a restore drill is due |

A row in `job_runs` for each job and day keeps a second run from repeating a job that finished. A job that failed is tried again. The day is the UTC date.

`scripts/cron/backup.js` runs separately, at night.

## Photos and logos

A person's photo and a project's logo take the same path. `src/shared/image.js` does the work, in JavaScript and WebAssembly only.

1. **Checked before decoding**: at most 2 MB; a JPEG, PNG or WebP by its own bytes, whatever its name says; at most 10,000 pixels a side and 25 million in all.
2. **Made again**: turned upright, cropped to the centre square, resized to 256 px and written as a new file. The original is never kept, and its metadata (such as where it was taken) goes with it. A photo becomes a JPEG. A logo becomes a PNG and keeps its transparency.
3. **Stored outside the web root** under a random name, in `storage/photos/` or `storage/logos/`. The row in `users` or `projects` holds the name and a version.
4. **Saved safely**: the new file is written first, then the row and its audit entry in one transaction, and the old file is deleted last.
5. **Served only to signed-in people** by an API route, never as a static file. The version in the address makes a new picture show at once.

If a file is missing, the screen shows the initials, or the project's own avatar. In answers a person is always `{ id, fullName, photoUrl }` and a project carries `logoUrl`. The stored name never leaves the server.

## What a backup holds, and what it does not

| In the nightly backup | Not in it |
|---|---|
| The whole database, with the vault's secrets still sealed | **The vault key.** Without it those secrets, and everyone's 2FA, cannot be read |
| `storage/photos/` | `BACKUP_KEY`, which opens the backup itself |
| `storage/logos/` | `.env` and the code |
| | `storage/mail/`, `storage/imports/` and earlier backups |
| | The original pictures people uploaded: they were never kept |

A new folder of files that must survive a disaster is added to `FOLDERS` in `src/shared/backup/index.js` and to [Backups and restoring them](../runbooks/database-recovery.md).

## Printouts

`renderPdf(template, data)` fills a template from `src/templates/printouts/` and prints it in one shared Chromium. The browser starts on first use, makes two PDFs at a time (`PDF_TAB_POOL_SIZE`) and closes when idle. The page may load only the template folder's files and the logo. Nothing comes from the internet.

## The installable app

`GET /sw.js` sends the service worker with a list of the app's static files and a version made from their contents. Those files are all it ever stores. **Everything personal is under `/api/`, which it never touches**: never serve a record, photo, PDF or export from anywhere else.
