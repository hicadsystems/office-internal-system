# Moving to a VPS

How the system moves from the shared cPanel account to a server the company controls (plan, sections 1 and 2; WP7).
Nothing in the code depends on cPanel (`CONVENTIONS.md`, *Hosting*), so this is a deployment task, not a rewrite:
move the code and the database, make a **new master key** on the new server, then **change the most sensitive
credentials** that were in the vault on shared hosting, because the old host could read the key. Last, restrict the
audit table **in the database itself**, which shared hosting could not do.

Never put a real key, password or credential in the repository, a chat, a ticket or a report.

## Before the day

1. **The owner decides** the date and the server (provider, region, size). Tell the users when the app will be stopped.
2. **The new server**: a current Ubuntu LTS (or similar), kept updated. SSH by key only, password sign-in off; a
   firewall that opens only SSH and HTTPS. Install Node 20 or later, MySQL 8 or MariaDB 10.11+ (with `mysqldump` and
   `mysql`), and the libraries Chromium needs for printouts (`npm run check:host` says if one is missing).
3. **The web front**: a reverse proxy (nginx or Caddy) with HTTPS for the app's domain, passing to the app on
   `localhost:3000`. The access gate (an IP allowlist or Cloudflare Access) as on cPanel, or better.
4. **The app as a service**: a system user of its own (for example `ois`), the code in its home (`~/ois`), started by
   systemd (`node src/server.js`, restarted on failure). The cron jobs of `deployment.md`, step 11, in that user's
   crontab.
5. **A rehearsal**: do every step below once with the newest backup, on the new server, while the old one keeps
   running. Then drop that rehearsal database and start the day from a fresh backup.
6. **The key custodians** have their copies at hand (`key-custody.md`): the vault key file and `BACKUP_KEY` come from
   them, never from the old host's folders.

## On the day

### 1. Stop the old app and take the last backup

1. Stop the app from being used (the cPanel app page's Stop button, or the IP gate), so nothing changes after the
   backup.
2. On the old host: `npm run cron:backup`, then `npm run backup:restore -- storage/backups/<that file> --check`.
3. Copy that file off the old host to the new server (`scp`, or download and upload). Note the commit the old host runs
   (`git -C ~/ois rev-parse --short HEAD`).

### 2. The code

```bash
git clone <the repository> ~/ois && cd ~/ois && git checkout <that commit>
npm ci --omit=dev
```

### 3. The database and its two users

Two database users, so the app itself can never change the audit trail:

- **`ois_migrate`**: every privilege on the database. Used only for restores and migrations (`migrate:up`), never by
  the running app.
- **`ois_app`**: the running app's user. Read and write on every table **except the audit trail**, which it may only
  read and add to (step 7).

```sql
CREATE DATABASE ois CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ois_migrate'@'localhost' IDENTIFIED BY '<a long random password>';
GRANT ALL PRIVILEGES ON ois.* TO 'ois_migrate'@'localhost';
CREATE USER 'ois_app'@'localhost' IDENTIFIED BY '<another long random password>';
```

Both passwords are **new**: nothing the old host knew is reused.

### 4. The variables and the keys

`~/ois/.env` (owner-only, `chmod 600`), from `.env.example`, with **new** values for everything the old host knew:

- `NODE_ENV=production`; `DB_NAME=ois`, `DB_USER=ois_app` and its password
- `JWT_SECRET`: a **new** long random string (everyone signs in again)
- `BACKUP_KEY`: **the old one for now** (step 5 needs it to open the backup); it is changed in step 8
- `VAULT_KEY_FILE`: a path outside `~/ois` and outside any folder the provider backs up, for example
  `/home/ois/keys/vault.key.json`. Put the **custodian's copy** of the key file there (`chmod 600`, owned by `ois`)
- mail and printouts as `deployment.md`, step 5 (the SMTP password is changed with the mailbox's provider if the old
  host's mailbox moves too)

### 5. Restore

```bash
DB_USER=ois_migrate DB_PASSWORD='<its password>' npm run backup:restore -- <the backup file> --database ois
DB_USER=ois_migrate DB_PASSWORD='<its password>' npm run migrate:status
```

It must show nothing pending or changed. The photos and logos are back in `~/ois/storage/`.

### 6. A new master key, and every secret re-encrypted to it

The old host could read the key, so the key changes the moment the data leaves it:

```bash
DB_USER=ois_migrate DB_PASSWORD='<its password>' node scripts/vault/rotate-key.js --new-key
```

It adds a new key version to the key file, makes it current, and re-encrypts every secret and every 2FA secret to it
(each audited `ROTATE`). If it stops, run it again **without** `--new-key` until it reports nothing left. Then:

1. **Remove the old versions** from the key file (the JSON's `keys`, leaving only the new current one), once the
   rotation reports nothing on them. Reveal the canary in Company Secrets (or run `npm run check:host`) to prove the new
   key reads.
2. **Renew both custodians' copies** with the new key file (`key-custody.md`, *Making a copy*). Their old copies are
   kept, sealed, only until the last backup made on the old host is older than `BACKUP_KEEP_DAYS` (14 days), because
   only the old key reads those backups; then they are destroyed in front of the other custodian.

### 7. Restrict the audit trail in the database

On cPanel every database user had every right on its database, so the append-only audit trail was enforced in code
only (`CONVENTIONS.md`, *Access, audit and modules*). Here the app's user loses UPDATE and DELETE on it. As the database's
root user:

```sql
-- every table but the audit trail: read and write
SELECT CONCAT('GRANT SELECT, INSERT, UPDATE, DELETE ON `ois`.`', table_name, '` TO ''ois_app''@''localhost'';')
  FROM information_schema.tables
 WHERE table_schema = 'ois' AND table_name <> 'audit_trail';
-- run the statements it prints, then:
GRANT SELECT, INSERT ON `ois`.`audit_trail` TO 'ois_app'@'localhost';
FLUSH PRIVILEGES;
```

Check it: as `ois_app`, `UPDATE audit_trail SET action = action LIMIT 1;` and `DELETE FROM audit_trail LIMIT 1;` must
both be refused, and a sign-in must still add an audit row.

**From now on**, a release that adds a table runs its migration as `ois_migrate`, then gives `ois_app` the same four
rights on the new table (the `SELECT CONCAT(...)` above prints them). The nightly backup runs as `ois_app` with `SELECT`;
run `npm run cron:backup` once after this step to prove it still works.

### 8. A new backup key, start, check

1. Make a **new `BACKUP_KEY`** (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), put it in
   `.env`, and give both custodians the new one (`key-custody.md`). Keep the old one with the old key copies until the
   old backups expire (step 6).
2. Start the app (`systemctl start ois`), then `npm run check:host`: every line passes.
3. Both administrators sign in (2FA as before: their 2FA secrets were re-encrypted, not changed), a person with a photo
   and a project with a logo show, and the canary reveals.
4. `npm run cron:backup`, then `npm run backup:restore -- <that file> --check`.
5. **A restore drill** on a clean machine from this first new backup (`restore-drill.md`), with a custodian's **new**
   copy. Record it.
6. Point the domain at the new server (or open the gate), and tell the users.

### 9. Change the most sensitive credentials

The old host could read the old key, so **any credential that was in the vault on shared hosting may have been seen**.
Change the most sensitive ones where they are used, then enter the new value on each secret (an edit that changes a
password marks it rotated):

1. **Company secrets first**: the domain registrar, the cloud root accounts, the app store developer accounts, the
   e-mail provider's administrator.
2. **Production**: every secret on an environment marked production, then the servers' root and control-panel logins.
3. **Everything else**, in the order of what a leak would cost.

To see what is left, set `vault.rotation_days` (Settings > Vault) to the number of days since the move for a while, and
open the Vault's list of secrets not rotated (`#vault?filter=rotation`, the Dashboard's tile): every secret on it was
last changed while it lived on shared hosting. The job is done when that list is empty; then set the setting back.
Wipe what is no longer used instead of changing it.

### 10. Close the old host

1. Delete the app, its `.env`, the key file, `storage/` (backups included) and the database from the cPanel account;
   empty its trash. Cancel its cron jobs.
2. Change the cPanel account's own password, then close the account (or keep it only for what else it hosts).
3. Update `hosting.md` with the new server's answers, and `deployment.md` where the steps changed (systemd instead of
   the app page, `ois_migrate` for migrations). Note the move, and its date, in `CONVENTIONS.md`, *Hosting*.
