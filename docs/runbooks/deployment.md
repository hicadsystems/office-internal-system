# Deploying and rolling back

How the app goes onto the shared cPanel account, by hand. There is no deploy workflow (owner, 10/12/2026): the
developers deploy with these steps. Commands that work on the database (`npm run migrate:up`, `migrate:down`, `seed`,
`admin:create`) may run from a developer's machine with a `.env` pointing at the host's database (cPanel > Remote
MySQL must allow that machine's address), and the app restarts with the Restart button on its cPanel page
(`CONVENTIONS.md`, *CI and deployment*). `hosting.md` records what this host allows; where an answer there
changes a step here, follow `hosting.md`.

Never put a real credential in the repository, a chat or a report. The values below live only in cPanel's app
variables (or `.env` on the host) and with the two key custodians.

## First install

1. **Database**: cPanel > MySQL Databases. Make a database and a user with a long random password, and give the user
   all privileges on that database. Note the full names (cPanel adds the account prefix).
2. **Mailbox**: cPanel > Email Accounts. Make the sending mailbox (for example `no-reply@<domain>`); note the SMTP
   server and port from Connect Devices.
3. **The code**: put the repository in a folder outside `public_html`, for example `~/ois` (cPanel's Git Version
   Control, or upload a zip of `master`). `.env`, `node_modules/` and `storage/` are not in it.
4. **The Node.js app**: cPanel > Setup Node.js App > Create Application. Node 20 or later; application root `ois`;
   the application URL; startup file `src/server.js`; mode Production. The URL must be `https://`: browsers install the app
   (X1), and run its service worker, only over HTTPS.
5. **Variables** (on the app's page, or in `~/ois/.env`), from `.env.example`:
   - `NODE_ENV=production`
   - `DB_HOST=localhost`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` from step 1
   - `JWT_SECRET`: a long random string (64 or more characters); the server refuses to start with the example value
   - `VAULT_KEY_FILE`: the key file's path (step 7); outside `~/ois`, and outside the backed-up folders where the host
     allows it (`hosting.md`)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` from step 2
   - `PDF_CHROMIUM_PATH` empty, `PDF_TEMP_DIR=/home/<user>/ois/.chromium`
   - `BACKUP_KEY`: 64 hex characters of its own, never the vault key; an offline copy goes to the two key custodians
     with the vault key's (`database-recovery.md`, *Setting it up*). `MYSQLDUMP_PATH` and `MYSQL_PATH` only if
     `mysqldump` and `mysql` are not on the app's `PATH`
6. **Install**: in the cPanel terminal, enter the app's environment (the command at the top of its page, `source
   .../activate`), then `cd ~/ois && npm ci --omit=dev`. Without a terminal, use the app page's "Run NPM Install".
7. **The vault key**: `npm run vault:keygen` writes the key file where `VAULT_KEY_FILE` points, with owner-only
   permissions. Give an offline copy to each of the two key custodians at once (`key-custody.md`, from WP7). Without
   the key every secret is lost; never keep it next to a database backup.
8. **The database**: `npm run migrate:up`, then `npm run seed` (production runs no demo data).
9. **The first administrator**: `npm run admin:create`. It asks for a username, full name and e-mail, and prints a
   one-time password once. Give it to that person in person.
10. **Start, and the first two administrators**: Restart on the app's page. Then:
    - **Check the server's clock first.** 2FA codes depend on the time: the server accepts a code only for its own
      time, 30 seconds either side, so a server clock that is off refuses every correct code. In the terminal, compare
      `date -u` with a reliable clock (for example time.is); it should agree to within a few seconds. A shared host
      keeps its clock synced itself: if it is off, ask the host to fix it rather than working round it. The phones'
      clocks must be set automatically too.
    - **The first administrator** opens the URL and signs in with the username and the one-time password from step 9,
      chooses their own password (the one-time password then stops working), and sets up 2FA: scans the QR code with
      an authenticator app on their phone (or types the key shown beside it), enters a code to confirm, and saves the
      **ten recovery codes**. They are shown once and each works once: keep them offline, away from the phone (printed
      and locked away, or in a password manager the person alone holds), never in the repository, a chat or an e-mail.
    - **A second administrator**: the first one adds them (Administration > Users > Add Account, role Administrator),
      which shows a one-time password once; give it to that person in person. The second administrator signs in and
      does the same: their own password, 2FA, and their ten recovery codes kept offline.
    - Until two active administrators have 2FA, Users shows a warning. Do not stop at one: if the only administrator
      loses their phone and their recovery codes, nobody can reset anyone's 2FA. Check that both show 2FA on in Users.
11. **Cron jobs** (cPanel > Cron Jobs), with the app's environment:
    - once a day, for example 06:00: `cd ~/ois && <node> scripts/cron/daily.js` (the daily jobs; the administrators
      get a one-line e-mail that they ran). The jobs count the day in UTC whatever the server's time zone, so keep
      the time well away from midnight UTC (01:00 in Lagos)
    - once a night, for example 02:00: `cd ~/ois && <node> scripts/cron/backup.js` (the encrypted backup of the
      database, photos and logos, kept 14 days; run it once by hand first and check it, `database-recovery.md`)
    `<node>` is the Node binary of the app's environment (shown on its page). Give cron your e-mail so a failed run
    reaches you.
12. **Check**: `npm run check:host`. Every line must pass. If the PDF check fails, stop and tell the owner (P1
    depends on it). Write what the host allowed in `hosting.md`.
13. **The gate**: limit the app by IP (IP Blocker or `.htaccess`) or put it behind Cloudflare Access if the host allows
    it (`hosting.md`).

Checks after the first install: both administrators sign in with a 2FA code; a session survives a restart (sign in,
Restart the app, reload: still signed in); the daily job's e-mail arrives; `check:host` passes.

## Each later deployment

1. Note the commit now running (`git -C ~/ois rev-parse --short HEAD`) for the rollback.
2. Take a backup first: `npm run cron:backup` (the database, photos and logos; it prints the file it made).
3. Update the code to the new `master` commit, then `npm ci --omit=dev` and `npm run migrate:up`.
4. Restart the app (the app page's Restart button, or `touch ~/ois/tmp/restart.txt`).
5. `npm run check:host`, and sign in once. When anything under `public/` changed, people with the app open see "A new
   version of the Office Internal System is ready." and press Reload; there is nothing to clear by hand.

## Rolling back

- **Code only** (no migration in the release): put the previous commit back (`git -C ~/ois checkout <commit>`),
  `npm ci --omit=dev`, restart, `check:host`.
- **With migrations**: `npm run migrate:down` rolls back the last batch (the release's migrations), then the code as
  above. If a migration's DOWN cannot undo it cleanly, restore the backup taken in step 2 of the deployment instead
  (`database-recovery.md`), then the code.
- Never run `migrate:fresh` on the host: it is refused in production, and it would drop every table.
