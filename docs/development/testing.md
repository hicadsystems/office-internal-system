# Testing

## What there is

| Kind | Where | Needs |
|---|---|---|
| **Walkthroughs**: a real browser signs in and checks the rules, the screens, the printouts and the audit trail | `tests/e2e/<module>-walkthrough.js` | the app running on a fresh demo database, and Playwright |
| **Unit tests**: the vault's access table and billing's arithmetic, case by case | `tests/unit/*.test.js` | nothing |
| **Rule checks**: colours, forbidden files, secrets, commit messages | `scripts/checks/` | git |
| **Guide check**: every screen has its section, every picture is there | `scripts/guide/check.js` | nothing |

## Playwright

It is installed on the machine, not in the project:

```bash
npm install -g playwright
playwright install chromium
```

`NODE_PATH` lets the scripts find it. `CHROME=<path>` uses another browser.

## Running a walkthrough

```bash
npm run migrate:fresh
npm start
```

In a second terminal:

```bash
NODE_PATH=$(npm root -g) node tests/e2e/tasks-walkthrough.js
```

In PowerShell:

```powershell
$env:NODE_PATH = npm root -g
node tests/e2e/tasks-walkthrough.js
```

- **Start each one from `npm run migrate:fresh`.** They change the demo data. The app can stay running.
- The last line gives the count and the time. One failure, one browser error, or more than 5 minutes fails the run.
- `SHOTS=<folder>` saves screenshots. `BASE=<address>` uses another port.
- Each file's header says what else it needs. `static-tables-walkthrough.js` needs `mysqldump`, `mysql`, a `BACKUP_KEY`, and a database user who may create a database (`DB_ADMIN_USER=root DB_ADMIN_PASSWORD=rootpw` for the Docker one).
- A 2FA code works once, so a run may wait up to 30 seconds for the next.

**Never run one against a live system.** They add, change and delete records.

## Unit tests and checks

```bash
node --test tests/unit/*.test.js
npm run checks
npm run guide:check
```

Name the files as shown: Node 22 does not accept the folder alone. In PowerShell, give the two file names.

`npm run checks` reads what is committed, so run it after committing and before pushing.

## Writing a walkthrough

Each module has one, `tests/e2e/<module>-walkthrough.js`. CI finds it by its name. Start from the one in [Creating and Maintaining Modules](modules.md#4-check-the-backend). It checks:

1. **Through the API**: each rule, both allowed and refused; a 403 for someone without the privilege; the audit rows.
2. **On screen, desktop and light**: every action once.
3. **Desktop dark, phone light, phone dark**: each page and its main dialog.
4. **Each printout** opens in the preview with its pages.
5. `t.layoutIssues(page)` finds nothing, and there are no browser errors.

`tests/e2e/helpers.js` has the tools: `t.signIn`, `t.api`, `t.check`, `t.open`, `t.dialogOf`, `t.footBtn`. Use invented values only. One that touches the vault also proves that no demo secret appears in a list, an export, the audit trail or a log.

## Before you push

1. Every walkthrough passes, each on a fresh database.
2. The unit tests, `npm run checks` and `npm run guide:check` pass.
3. You looked at the screens yourself, at 1440 and 390 px, light and dark.
4. If the way things are built or run changed, these pages changed too, and `npm run docs:book` was run.

CI runs the rule checks and every walkthrough on each push. Its summary page says which failed and why. It skips the walkthroughs for a push that changes only Markdown outside `docs/manual/`.
