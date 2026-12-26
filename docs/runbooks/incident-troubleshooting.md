# Troubleshooting

Find what you see, then follow it to the cause and the fix. The messages quoted are the ones the app prints.

## First five minutes

Run these before anything else. They say which part to look at.

| Check | How |
|---|---|
| Is the app up, and does it reach the database? | open `https://<the app>/api/health` |
| What did it say? | the app's log: on cPanel, the log file named on the app's page; in development, the terminal |
| Can this machine do its work? | `npm run check:host -- --skip mail` |
| Is the database at this release? | `npm run migrate:status` |

| Health answers | Meaning | Go to |
|---|---|---|
| `200` with `"database":"connected"` | both are fine | the symptom, below |
| `503 DB_UNAVAILABLE` | the app is up, the database is not | [The database is down](#the-database-is-down) |
| nothing, or the host's own error page | the app is not running | [The app will not start](#the-app-will-not-start) |

On the host, enter the app's environment first (the command at the top of its cPanel page).

## Find your symptom

| What you see | Go to |
|---|---|
| Somebody cannot sign in | [Cannot sign in](#cannot-sign-in) |
| A lost phone, or no recovery codes | [2FA is lost](#2fa-is-lost) |
| The daily "jobs ran" e-mail did not come | [The cron e-mail is missing](#the-cron-e-mail-is-missing) |
| No e-mail arrives at all | [E-mail is not sent](#e-mail-is-not-sent) |
| "The printout could not be made" | [A PDF fails](#a-pdf-fails) |
| "The nightly backup FAILED" | [The backup failed](#the-backup-failed) |
| A secret will not reveal | [A reveal is refused](#a-reveal-is-refused) |
| The app stopped and started by itself | [The app restarted](#the-app-restarted) |
| An invoice will not issue | [An invoice will not issue](#an-invoice-will-not-issue) |
| An invoice was not e-mailed | [An invoice e-mail was not sent](#an-invoice-e-mail-was-not-sent) |
| "You Do Not Have Access to This Page", or a button is missing | [Something is not allowed](#something-is-not-allowed) |
| A page, a style or a change does not show | [A screen is wrong](#a-screen-is-wrong) |
| A migration stops | [Migrations](#migrations) |
| Initials where a photo was | [A photo or a logo is missing](#a-photo-or-a-logo-is-missing) |

## The app will not start

The first `[OIS]` or `Error` line in the log names the cause.

| The log says | Cause | Fix |
|---|---|---|
| `Database connection failed (...): connect ECONNREFUSED` | the database is down, or the host or port is wrong | start it; check `DB_HOST` and `DB_PORT` |
| `Database connection failed (...): Access denied for user` | the user or the password is wrong | correct `DB_USER` and `DB_PASSWORD` |
| `Database connection failed (...): Unknown database` | the name is wrong, or it was never made | correct `DB_NAME`. cPanel adds the account's name in front |
| `Server requested authentication using caching_sha2_password` | the database user signs in a way that needs TLS | in development, [Local setup](../development/setup.md#2-the-database); on a host, ask for a `mysql_native_password` user |
| `Could not sync the privilege catalogue ... Table '...privileges' doesn't exist` | the database is empty | `npm run migrate:up`, then `npm run seed` |
| `FATAL: Set a strong JWT_SECRET` | production with no `JWT_SECRET`, or the example one | set a long random one |
| `The vault key file could not be read (VAULT_KEY_FILE): ENOENT` | no key file at that path | correct the path, or put the key file back ([Key custody](key-custody.md#when-a-copy-is-lost)). **Do not make a new key on a system that holds secrets**: it opens none of them |
| the same, with `EACCES` | the app's user may not read it | give the file to that user, permissions `600` |
| `The current vault key version is missing` | the file lost its current version | put a custodian's newest copy back |
| `Could not listen on ...: EADDRINUSE` | something already uses the port | stop the other copy, or change `PORT` |
| `Cannot find module` | packages were not installed | `npm ci --omit=dev` |
| `Module "...": GET /api/... has no privilege check` | a route was written without its guard | add `requirePrivilege` ([Modules](../development/modules.md#guards)) |

## The database is down

`/api/health` answers 503, and pages say something went wrong.

1. Check the database: cPanel's MySQL page, or `docker ps` in development. Common causes are a full disk, a changed password and the host's own maintenance.
2. Bring it back. **The app recovers by itself**: no restart and no migration is needed.
3. If data was lost, go to [Backups and restoring them](database-recovery.md).

## Cannot sign in

| What the person sees | Cause | Fix |
|---|---|---|
| "Invalid username or password." | either is wrong; the message does not say which | they try again, or use **Forgot password**; or an administrator opens them in **Users** and presses **Reset Password** |
| "This account is locked for ... more minutes" | too many wrong tries in a row (the Sign-in settings: placeholder 5 tries, 15 minutes) | wait, or **Users**, the person, **Unlock**. Ask whether the tries were theirs: the Audit Trail lists each one |
| "This user account has been deactivated." | an administrator deactivated it | reactivate it in **Users**, if that is right |
| "Too many failed password attempts. Please wait 15 minutes" | 25 failures from one internet address, perhaps a whole office | wait 15 minutes |
| "That code is not right. Codes change every 30 seconds." | a mistyped code, a code used already, or **a clock that is off** | see below |
| "The sign-in has expired." | more than 5 minutes passed between the password and the code | start again |
| The Forgot Password e-mail never comes | the page never says whether an account exists. A code goes only to an active account with an e-mail address, 3 times an hour at most | check the address in **Users**; the Audit Trail says why no code went; then [E-mail is not sent](#e-mail-is-not-sent) |
| Everybody was signed out at once | `JWT_SECRET` changed | keep it the same between releases. They sign in again |
| "This session is locked" | nobody used it for `SESSION_IDLE_MINUTES` (15) | they unlock it with their password. This is meant to happen |

**When correct codes are refused**: one person means their phone's clock is off, so they set it to automatic. **Everybody means the server's clock is off.** Compare `date -u` on the server with a reliable clock. Codes allow about 30 seconds either way. Ask the host to correct it.

## 2FA is lost

A person who lost their phone:

1. **They have a recovery code**: they choose the recovery code on the sign-in page. Each works once.
2. **They have none**: an administrator makes sure it is really them, in person or on a call, then opens them in **Users** and presses **Reset 2FA**. Their sessions end, and they set 2FA up again at their next sign-in. Forgot Password does not help here: it changes the password only.

**An administrator who lost theirs** is reset by another administrator. That is why there are always two.

**When no administrator can sign in**, someone with access to the server makes a new one: `npm run admin:create`. It prints a one-time password once. That person signs in and resets the others. Write down that it was done.

**When everybody gets an unexpected error after a correct password**, the vault key has probably changed: 2FA secrets are sealed with it. The log says `No vault key has version`, or that a value could not be decrypted. Put the right key file back ([Key custody](key-custody.md#when-a-copy-is-lost)).

## The cron e-mail is missing

Each active administrator with an e-mail address gets "the daily jobs ran" once a day. When it stops:

1. **Did the jobs run?** In the database: `SELECT job_name, run_date, status, note FROM job_runs ORDER BY id DESC LIMIT 12;`
2. **No rows for today**: cron did not run them. In cPanel, Cron Jobs, check the line is there, with the right folder and the right Node program ([Deploying](deployment.md#first-install), step 11). Then run it by hand: `npm run cron:daily`.
3. **`system.heartbeat` is `failed`**: they ran, but the mail did not go. See [E-mail is not sent](#e-mail-is-not-sent).
4. **`system.heartbeat` is `done`**: it was sent. Check the spam folder, and the address in **Users**.
5. **Another job is `failed`**: its `note` says why. Fix that and run `npm run cron:daily` again. Jobs already done today are skipped, and failed ones are tried again.
6. **A job stays `running`**: the process was stopped in the middle. That day's run is not repeated, and the next day's is not affected.

The day is the UTC date.

## E-mail is not sent

1. **The start-up log** says where e-mail goes. `WARNING: SMTP_HOST is not set` in production means nowhere: set the `SMTP_*` values and restart.
2. **Send one**: `npm run check:host -- --mail-to <your address>`. The Mail line passes, or the line above it says `An e-mail could not be sent:` and why.

| Why | Fix |
|---|---|
| `ECONNREFUSED`, `ETIMEDOUT` | the server or port is wrong, or the host blocks it. Compare with cPanel, Email Accounts, Connect Devices |
| `Invalid login`, `535` | the mailbox's name or password is wrong, or its password changed |
| a TLS or `wrong version number` error | `SMTP_SECURE=true` goes with port 465, and `false` with 587 |
| it says sent, and nothing arrives | spam, or the host's hourly limit ([What the host allows](hosting.md)) |

In development nothing is sent. Each message is a file in `storage/mail/`.

A failed e-mail never undoes the change it was about. A task is still assigned.

## A PDF fails

"The printout could not be made" means the server tried and failed. Look for `[printouts]` in the log, or run `npm run check:host -- --skip mail`.

| What you see | Cause | Fix |
|---|---|---|
| "There are ... lines: too many to print in one PDF" | more than 3,000 lines | narrow the filters, or use Export |
| `PDF_TEMP_DIR (...) cannot be created or written to` | the folder is wrong | set it to a folder inside the app, such as `/home/<user>/ois/.chromium`, and restart |
| `cannot be run from there` | the host does not let programs run from that folder | the same |
| `PDF_CHROMIUM_PATH points to a file that does not exist` | the browser moved | correct it, or empty it on Linux to use the bundled one |
| `No Chrome or Edge installation was found` | Windows, with neither | install one, or set `PDF_CHROMIUM_PATH` |
| `error while loading shared libraries` | a new server lacks what Chromium needs | install the library it names |
| `The printout timed out`, `Target closed` | too little memory, or a very long printout | try again; set `PDF_TAB_POOL_SIZE=1`; ask the host about memory limits |
| `spawn ETXTBSY`, once, just after a start | two PDFs asked for while the browser was unpacking | try again |
| The PDF is made, but the preview is empty | the browser, not the server | press **Download PDF**; reload the page |

## The backup failed

The e-mail and the log give the reason. **Earlier backups are not touched.** Fix it the same day, then run `npm run cron:backup` by hand and check the file with `npm run backup:restore -- <file> --check`.

| Reason | Fix |
|---|---|
| `BACKUP_KEY is not set` | set it. Cron may not see what is set only on the app's cPanel page; a value in `.env` works for the app and for cron |
| `BACKUP_KEY must be 64 hexadecimal characters` | copy it again, whole |
| `BACKUP_KEY is the vault key` | make a key of its own ([Backups](database-recovery.md#setting-it-up)) |
| `Neither mysqldump nor mariadb-dump was found`, `spawn ... ENOENT` | set `MYSQLDUMP_PATH` to the program |
| `mysqldump failed (exit 2): ... Access denied` | the database user or its rights changed |
| `ENOSPC` | the disk is full. Copy old backups off the server, then delete them |

**No e-mail, and no new file either**: cron did not run it. Check the cron line, as above.

**A backup that will not open** (`the BACKUP_KEY is not the one it was made with, or the file was changed`): try the key custodians' copy, then an earlier file.

## A reveal is refused

| What the person sees | Cause | Fix |
|---|---|---|
| Confirm It Is You | they last confirmed longer ago than the Vault setting allows (15 minutes) | they enter their password or a 2FA code. This is meant to happen |
| "This is a production secret you are not granted." | a member needs a grant for production | the project's lead or an administrator: the project, **Secrets**, **Grant Access** |
| "You do not reach this secret." | they are not on the project; or it is a server's secret, and they lead no project with an active environment there | add them to the project, if that is right |
| It worked last week | the grant's last day passed, it was revoked, or they left the project | grant it again, if that is right |
| "You have revealed ... secrets in the last hour, the most allowed." | the hourly limit (Vault settings, 30) | wait. **If they did not reveal that many, treat it as an incident**: read the Audit Trail for `REVEAL`, end their sessions with Reset Password, and change what was seen |
| "This secret was wiped: its value is gone." | someone wiped it, and it cannot come back | the Audit Trail says who and when. Change the credential where it is used, and add it again |
| An unexpected server error, for every secret | the key file is not the one that sealed them. The log says `No vault key has version` or that a value could not be decrypted | put the right key file back ([Key custody](key-custody.md#when-a-copy-is-lost)) |

Who reaches what is in [CONVENTIONS.md](../../CONVENTIONS.md), *The vault*. Never work round a refusal by copying the value somewhere else.

## The app restarted

The host may stop the app when it is idle, or when it uses too much memory. **This is normal, and nothing saved is lost.**

| After a restart | What happens |
|---|---|
| Signed-in people | stay signed in: sessions are in the database |
| A running timer | keeps running: only its start is stored |
| The daily jobs and the backup | are not affected: cron runs them |
| The first page, and the first PDF | are slower |
| The hourly count of reveals, and failed sign-ins by address | start again from nothing |
| A form someone was filling in | is still on their screen: they press Save again |

If it restarts **again and again**, read the log just before each start. A crash prints its error. No error usually means the host's memory limit: set `PDF_TAB_POOL_SIZE=1`, and ask the host.

To restart it yourself, use **Restart** on the app's cPanel page.

## An invoice will not issue

Nothing changes when Issue is refused. The message says what to put right:

| Message | Fix |
|---|---|
| "This client has no billing details" | **Rates and Billing Details**: add the client's bill-to text and invoice e-mail |
| "A draft with no lines cannot be issued." | **Add Time** or **Add Fixed Line** |
| "... time entries have no rate" | it names up to five. Add a rate for the person, the project or the client that **starts on or before the day worked**. Or set the default rate in Settings |
| "The total is now ..., not ..." | a rate, the VAT or the time changed while it was open. Look at the draft again, then issue |
| "The total must be above zero" | the lines add up to nothing |
| "The setting billing. ... must be ..." | correct it in **Settings**, Billing |
| "This invoice has been issued: it never changes." | someone issued it already. To correct it, **Void** it and issue a new one |
| There is no **Issue** button | only administrators bill |

**Check the Billing settings before the first real invoice.** The currency, VAT, company details and payment details start as placeholders, and they are printed on it.

An invoice that has payments is not voided until they are removed, each with its reason.

## An invoice e-mail was not sent

| Message | Fix |
|---|---|
| "... could not be e-mailed to .... Nothing was sent or changed." | the mail server refused it: [E-mail is not sent](#e-mail-is-not-sent). Then press **E-mail Invoice** again |
| "This client has no invoice e-mail" | add it on **Rates and Billing Details** |
| "The client's invoice e-mail is now ..." | someone changed it while the page was open. Check the new address and confirm |
| "This is a draft: issue it first." | issue it |
| "The printout could not be made" | the PDF failed, not the mail: [A PDF fails](#a-pdf-fails) |
| It says sent, and the client has nothing | the invoice's **History** shows when and to whom. Check the address and their spam folder |

The invoice stands whether or not the e-mail goes. **Print** gives the same PDF to send another way.

## Something is not allowed

1. **The page says "You Do Not Have Access to This Page"**: their role lacks it. An administrator changes the role in **Roles**. It applies at once, with no new sign-in.
2. **The page opens but a button is missing, or a save is refused**: the rule is about the record. Usually they are not on that project, or only its lead may do that. The message says which.
3. **An administrator is refused too**: a name does not match in the code. The screen ID must be the same in the module's manifest, its routes and `nav.js`. Restart the app after changing a manifest.

| Answer | Meaning |
|---|---|
| 401 | not signed in |
| 403 `FORBIDDEN` | the role lacks the privilege |
| 403 `CSRF` | the request did not come from the app: a script must send `X-Requested-With: ois` |
| 403 `PASSWORD_CHANGE_REQUIRED`, `TWO_FACTOR_SETUP_REQUIRED` | the account has not finished its first sign-in |
| 404 `Endpoint not found` | no such address: the module is not mounted, or the app was not restarted |
| 409 | it clashes with what is there; the message says how |
| 422 | something typed is wrong; `fields` says what |
| 423 `SESSION_LOCKED` | the session is locked |
| 500 `INTERNAL_ERROR` | a fault in the app: the log has the reason, after `[OIS Unhandled Error]` |

## A screen is wrong

| What you see | Cause | Fix |
|---|---|---|
| "Could Not Load the List", or "cannot reach the server" | the network, or the app is down | check `/api/health` |
| "Unable to Load This Page" | the screen's file did not load, or its name is wrong in `nav.js` | reload; in development, the browser's console names the file |
| A page goes to the dashboard | no page has that address | check its `pattern` in `nav.js` |
| The old version after a release | the browser still has it | press **Reload** in the banner, or close every tab of the app and open it again |
| Something has no style | its class is not in the compiled CSS | `npm run css:build` |
| An empty space where an icon should be | the icon is not in the sprite | [Adding an icon](../development/frontend.md#adding-an-icon) |

**Is it the server or the screen?** Open the browser's tools (`F12`), Network, and read the `/api/` answer. If it is right, the fault is in the screen.

## Migrations

`npm run migrate:status` first. The states are explained in [Database and migrations](../development/database.md#running-migrations).

| Message | Fix |
|---|---|
| `Migration integrity check failed`, `[CHANGED]` or `[MISSING]` | put the file back exactly as it was (`git checkout -- <file>`). Make a new migration for the change. Never edit the `migrations` table |
| `Could not acquire migration lock` | another run is going. Wait, then try again |
| `must contain both "-- UP" and "-- DOWN" sections` | add the missing one |
| `Refusing to run migrate:fresh when NODE_ENV=production` | right: it would drop every table |

### A migration stopped half way

MySQL keeps each statement that worked, so the database is between two states and the file is still `PENDING`. Running it again would fail on the first statement.

1. The message lists the statements that ran and the one that failed.
2. **On the live system**, restore the backup taken before the release, unless undoing those statements is plainly safe.
3. Otherwise undo them by hand, the last one first: drop the column or the table they added.
4. Correct the file. This is allowed only because it was never recorded as applied, here or anywhere else.
5. `npm run migrate:up`, then `npm run migrate:status`.

## A photo or a logo is missing

The initials show when a picture's file is not there. **Usually the database was restored or moved without `storage/photos/` and `storage/logos/`.** Restore them from the same backup ([Backups](database-recovery.md#restoring)). If one picture is affected, the person uploads it again.

An upload that is refused says why: over 2 MB, not a JPEG, PNG or WebP, or a file that cannot be read. An SVG logo is never accepted.

## Reading what happened

- **Audit Trail** (Administration): who did what, and when, sign-ins and reveals included. Filter by person, action or table.
- **The app's log**: what failed. It never holds a password, a code or a secret, so it may be read by whoever fixes it.
- **`job_runs`** in the database: what the daily jobs did.

## Before you ask for help

Send what you did, what you expected, what happened and when; the exact message, and its code; the log from that minute; whether it is one person or everybody; and what changed recently. **Never send a password, a code, a key, `.env` or a customer's data.**
