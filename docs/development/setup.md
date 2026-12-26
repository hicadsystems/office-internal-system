# Local Setup

From a fresh clone to a signed-in screen.

## 1. What you need

- Node.js 20 or later, with npm.
- MySQL 8 in Docker (below), or your own MySQL 8 or MariaDB 10.11+.
- For printouts: nothing on Linux, where the bundled browser is used. On Windows, an installed Chrome or Edge is found by itself. On macOS, set `PDF_CHROMIUM_PATH`.
- For walkthroughs and guide pictures: Playwright ([Testing](testing.md#playwright)).
- For the backup: `mysqldump` and `mysql` on the `PATH`.

## 2. The database

```bash
docker run -d --name ois-db -e MYSQL_ROOT_PASSWORD=rootpw -e MYSQL_DATABASE=ois -e MYSQL_USER=ois -e MYSQL_PASSWORD=ois_password -p 3306:3306 mirror.gcr.io/library/mysql:8.0
```

Give it half a minute to start, then set how its user signs in:

```bash
docker exec ois-db mysql -uroot -prootpw -e "ALTER USER 'ois'@'%' IDENTIFIED WITH mysql_native_password BY 'ois_password';"
```

Without this the app may stop with `Server requested authentication using caching_sha2_password`: MySQL 8's default sign-in needs TLS, which a local database does not use. CI does the same. It is for development databases only.

With your own server, create an empty `utf8mb4` database and a user with all privileges on it.

## 3. The configuration

```bash
cp .env.example .env
```

Set these; the rest have working defaults:

| Variable | Value for development |
|---|---|
| `DB_PASSWORD` | `ois_password` |
| `JWT_SECRET` | any long text |
| `BACKUP_KEY` | only to run the backup: 64 hex characters, from the command in `.env.example` |

`.env` is never committed. Every variable is explained in the [README](../../README.md), section 5.

## 4. Install and start

```bash
npm ci
npm run vault:keygen
npm run migrate:fresh
npm start
```

Keep this order. `vault:keygen` writes a development key to `storage/keys/`, and the demo accounts' 2FA secrets are encrypted with it when `migrate:fresh` seeds them. **`migrate:fresh` drops every table first**; it refuses to run in production.

`npm run dev` starts the server and restarts it when a server file changes.

## 5. Sign in

Open `http://localhost:3000`. The demo accounts are in the [README](../../README.md), section 8. Use `admin` with `Admin123`, then a 2FA code. This prints one:

```bash
node -e "const {TOTP_SECRETS}=require('./src/db/seeds/demo/002_accounts.js');require('otplib').generate({secret:TOTP_SECRETS.admin}).then(console.log)"
```

Change `admin` to `lead1`, `dev1` or `dev2` for another account. A code works once: for a second sign-in, wait up to 30 seconds for the next. You can also add the secret to an authenticator app by hand.

These accounts exist only in development. The seeds in `src/db/seeds/demo/` never run when `NODE_ENV=production`.

## 6. Check it

1. `npm run migrate:status` lists every migration as `APPLIED`.
2. `curl http://localhost:3000/api/health` answers `{"data":{"status":"ok","database":"connected"}}`.
3. `npm run check:host` checks the database, sessions, mail, the vault key, one PDF and the pictures. Every line says `ok`.

E-mail is not sent in development. Each message is written to `storage/mail/`, where you can open it.

## Docker for everything

`docker compose up --build` runs the database and the app together, migrated and seeded, on port 3000. The image holds a copy of the code, so run it again after a change. For daily work, run Node directly.

`docker compose down` stops it. Adding `-v` deletes its database and its vault key too.

## Next

[Creating and Maintaining Modules](modules.md).
