# The restore drill

Proof that the system comes back from its backup: an encrypted backup and the vault key, kept apart, are put back onto
a clean machine, and the vault's secrets, a profile photo and a project logo read correctly (plan, section 2; WP7).
Record each drill in the app: **Vault > Restore Drill and Keys > Record Drill**.

Never put a real key, password or secret in the repository, a chat, a ticket, a drill's notes or a report.

## When

- **Once before the vault holds real data**, then **at least every `vault.drill_days` days** (Settings > Vault, 90
  days: about once a quarter).
- The page's banner turns amber when the last recorded drill is older than that, or none is recorded, and the daily
  job (`vault.drill-reminder`) e-mails the active administrators **on Mondays** until a drill is recorded.
- Also after anything that changes how the system comes back: a key rotation (`rotate-key.js --new-key`), a new
  `BACKUP_KEY`, a move to another host (`vps-migration.md`).

## What a drill needs

| What | Where it comes from |
|---|---|
| A **clean machine**: a development laptop or a throw-away VPS, never the live server | Node 20 or later, MySQL 8 or MariaDB 10.11+, the `mysql` client on the `PATH` (or `MYSQL_PATH`) |
| The repository **at the release the backup was made with** | `git clone`, then `git checkout <the live commit>` (`deployment.md`: note it before each deployment) |
| The **newest backup file** (`ois-backup-<time>.tar.gz.enc`) | copied off the server (`database-recovery.md`, *Copying backups off the server*) |
| **`BACKUP_KEY`** | a key custodian's offline copy (`key-custody.md`) |
| The **vault key file** | a key custodian's offline copy. Alternate: copy A one drill, copy B the next, so each copy is proved in turn |
| The **canary secret**, a **profile photo** and a **project logo** in the backup | made once on the live system (below) |

## Once, on the live system: the canary, a photo, a logo

1. On the server (or from a machine whose `.env` points at the live database and holds the live vault key):

   ```bash
   npm run vault:restore-drill -- --make-canary
   ```

   It adds a company secret named `Restore drill canary <12 characters>`. Its value is random and **not a
   credential**; the 12 characters at the end of its name are the start of the value's SHA-256, so the drill can confirm
   the value reads correctly without anyone looking at it. Run again, it changes nothing. Do not wipe or edit it.
2. Make sure at least one person has a **profile photo** (their own profile page) and at least one project has a
   **logo** (the project's record): the drill checks that they come back and display.
3. The next nightly backup holds all three (or run `npm run cron:backup` by hand).

## The drill, on the clean machine

1. **The code**: clone the repository, check out the live release, `npm ci`.
2. **`.env`**: copy `.env.example` and set `DB_HOST`, `DB_USER`, `DB_PASSWORD` for this machine's database server and
   `BACKUP_KEY` from the custodian's copy. Leave `VAULT_KEY_FILE` as it is: the drill is given the custodian's copy with
   `--key-file`, read straight from their encrypted drive, so the key is never copied onto this machine's disk.
3. **An empty database**, for example `CREATE DATABASE ois_drill CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
   with all privileges on it for `DB_USER`.
4. **Run the drill**:

   ```bash
   npm run vault:restore-drill -- <the backup file> --database ois_drill --storage ./storage \
     --key-file <the custodian's copy of the key file>
   ```

   (`--storage ./storage` puts the photos and logos where a clean checkout's app reads them; the folder must be empty.)
   It restores the backup into the empty database and folder, then checks:

   | Line | Means |
   |---|---|
   | `ok the schema` | every migration of this release is in the restored database |
   | `ok the canary ... reads correctly with key version N` | the key copy opens the vault's secrets |
   | `ok ... photo(s) ... read as a picture` | every profile photo the records name came back and displays |
   | `ok ... logo(s) ... read as a picture` | every project logo the records name came back and displays |

   It ends with **PASSED**, **PARTLY** (it restored, but there was no photo or no logo to check: add one on the live
   system) or **FAILED**, and prints a line for Record Drill's notes. It never prints the canary's value or a key.
5. **Look at it**: `DB_NAME=ois_drill npm start`, open `http://localhost:3000`, sign in as an administrator (your own
   password and 2FA, as they were when the backup was made), open a person with a photo and a project with a logo:
   both show. Reveal the canary in Company Secrets if you want to see the vault answer through the app.
6. **Clean up**: stop the app, drop the database, delete the backup copy, `./storage/photos/` and `./storage/logos/`
   from this machine, and unplug the custodian's drive. Nothing from the drill stays behind.
7. **Record it**: Vault > Restore Drill and Keys > **Record Drill**: the date, who did it, the result (Passed, Partly
   or Failed) and the notes (the script's line, how long it took, anything to correct here). **Never a password or a
   key in the notes.** Then **Record a Check** on the custodian whose copy was used.

## When it fails

| Failure | What to do |
|---|---|
| `The backup could not be decrypted` | the `BACKUP_KEY` is not the one the backup was made with, or the file was damaged: try the previous night's file; if every file fails, the `BACKUP_KEY` copies are wrong (`key-custody.md`) |
| `already has N tables` | the database is not empty: make a new one |
| `FAIL the schema` | the code is not the backup's release: check out the live commit and run again |
| `FAIL the canary: could not be decrypted with key version N` | this key copy lacks that version (it predates a rotation) or is not the vault's key: try the other custodian's copy, then renew the stale copy (`key-custody.md`) |
| `FAIL the canary: ... does not match its label` | the canary was edited: make a new one (wipe the old one first), take a new backup, drill again |
| `FAIL a photo` / `FAIL a logo` | the backup lacks a picture its records name: check the nightly backup's log (`database-recovery.md`) |
| `No canary secret is in this database` | make it on the live system (above), take a new backup, drill again |

Record a failed drill as **Failed**, fix the cause, drill again the same week, and record that one too.

## Drills done

| Date | Where | Result |
|---|---|---|
| 17/12/2026 | The development and test machine, against a backup of the demo database made by WP2's script (`npm run cron:backup`), restored into an empty database with `scripts/vault/restore-drill.js` (WP7) | **Passed**: the schema, the canary read with the development key, one photo and one logo. A second run with another key file failed on the canary, as it must. This proves the procedure and the script; it was not the live system, which is not yet installed (`hosting.md`). |

The first drill on the live system is due once it is installed and **before any real secret goes into the vault**:
record it on the page and add it to this table.
