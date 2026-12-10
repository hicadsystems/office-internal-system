# Backups and restoring them

The nightly backup (WP2) and how to get the system back from it. `deployment.md` sets the cron job up; `hosting.md`
records what the host allows. Never put a real key or password in the repository, a chat, a ticket or a report.

## What a backup is

`npm run cron:backup` (the nightly cron job) makes one file in `BACKUP_DIR` (default `storage/backups/`):
`ois-backup-<yyyymmdd>T<hhmmss>Z.tar.gz.enc`, the time in UTC. It holds:

| Inside | What |
|---|---|
| `manifest.json` | when it was made, from which database, how many photos and logos |
| `database.sql` | `mysqldump` of the whole database (every table, the audit trail and the vault's encrypted secrets included) |
| `photos/` | `storage/photos/`: the profile photos (WP1) |
| `logos/` | `storage/logos/`: the project logos (WP3; skipped until that folder exists) |

It is a tar, gzipped, then encrypted with AES-256-GCM under **`BACKUP_KEY`**. It never holds the vault key, `.env`, a
key file, the other backups, `storage/mail/` or `storage/imports/`. Backups older than `BACKUP_KEEP_DAYS` (14) days are
removed by the same run. When a run fails, it prints why, e-mails the active administrators and exits with an error,
so cron's own e-mail reports it too; the earlier backups are untouched.

**Two keys, kept apart.** The vault's secrets inside `database.sql` are still encrypted with the **vault key**, which
is never in a backup. So getting the system back needs three things: a backup file, `BACKUP_KEY` to open it, and the
vault key (`key-custody.md`, from WP7) to read the secrets in it. Keep an offline copy of `BACKUP_KEY` with the two key
custodians, apart from the backup files. Without `BACKUP_KEY` no backup can be opened; without the vault key the
restored secrets cannot be read (everything else can).

### Setting it up

1. Make the key once: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Put it in the app's
   variables (or `.env`) as `BACKUP_KEY`, and give the custodians their offline copies. It must not be the vault key
   (the backup refuses one that is).
2. `mysqldump` and `mysql` must run from the app's environment (cPanel has both). If they are not on the `PATH`, set
   `MYSQLDUMP_PATH` and `MYSQL_PATH`. On MariaDB, `mariadb-dump` and `mariadb` are found by themselves.
3. Run `npm run cron:backup` once by hand: it prints `Backup made: ...`. Then
   `npm run backup:restore -- storage/backups/<that file> --check` must say the file is whole.
4. The cron job: `deployment.md`, first install, step 11.

## Copying backups off the server

Where the copies go is **not decided yet** (the owner's open item, `CONVENTIONS.md` *Open items*). Until it is, an
administrator copies them by hand **at least once a week**:

1. cPanel > File Manager, open `BACKUP_DIR` (or `scp` it over SSH if the host allows SSH, `hosting.md`).
2. Download the newest `ois-backup-*.tar.gz.enc`.
3. Keep it on company storage the host cannot reach, **never next to the vault key or `BACKUP_KEY`**. The file is
   encrypted, so it may sit on ordinary storage.
4. Now and then, check a copy opens: `npm run backup:restore -- <file> --check` on a development machine with the same
   `BACKUP_KEY`.

## Restoring

Restore into a **new, empty database**: the restore refuses a database that already has tables (`--force` overrides it,
only when you mean to load over what is there). Put the code back at the same release first (`deployment.md`).

1. **Stop the app** from being used: the app page's Stop button, or the IP gate (`deployment.md`, step 13).
2. **The key**: the `BACKUP_KEY` the backup was made with must be in the app's variables (or `.env`). The vault key
   (`VAULT_KEY_FILE`) must be the one the database's secrets were encrypted with.
3. **Check the file**: `npm run backup:restore -- <file> --check`. It decrypts and checks it and changes nothing. If it
   says the file cannot be decrypted, the key is wrong or the file was damaged: try the previous night's file.
4. **A new empty database**: cPanel > MySQL Databases, make one and give the app's database user all privileges on it.
5. **Restore**: `npm run backup:restore -- <file> --database <the new database>`. It loads `database.sql` into it and
   puts the photos and logos into `storage/photos/` and `storage/logos/` (a file with the same name is replaced; nothing
   else there is removed). `--storage <folder>` puts them somewhere else instead.
6. **Point the app at it**: set `DB_NAME` to the new database, then Restart the app.
7. **Check**: `npm run migrate:status` shows nothing pending or changed for this release; `npm run check:host` passes
   (its vault key check proves the vault key works); an administrator signs in (with 2FA as usual; the accounts,
   passwords and 2FA are as they were when the backup was made); a person with a photo shows it.
8. **Open the app again**, and write in `hosting.md` (or the incident note) which backup was restored and what was lost
   since it was made.

Without the app's tools (no terminal), the backup can be opened by hand on another machine with the repository and the
same `BACKUP_KEY` in `.env`: `npm run backup:restore -- <file> --database <a local database> --storage <a folder>`,
then load that database into the host through phpMyAdmin (Export, then Import) and upload the photos and logos to
`storage/` with the File Manager.

## The restore drill

The plan asks for a restore onto a clean machine before the vault holds real data, then every `vault.drill_days` days
(Settings, 90): the steps above, on a development machine, from a copy taken off the server. WP7 records the drills
(Vault > Restore Drill and Keys) and warns when the last one is too old.
