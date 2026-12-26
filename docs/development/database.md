# Database and Migrations

## The rules

- MySQL 8 or MariaDB 10.11+, `utf8mb4_unicode_ci`.
- **No stored procedures, functions, triggers or views.** Logic is in the services.
- All SQL is in `*.repo.js`, with `?` placeholders. A column name that comes from a request is chosen from a list in the code, never pasted in.
- Every table has `id INT UNSIGNED AUTO_INCREMENT`, `created_at`, `updated_at`, `created_by` and `updated_by`.
- **Every link is a foreign key.** Static Tables reads them to know whether a row is in use.
- A lookup table starts with `ref_` and has `code`, `name`, `color`, `sort_order`, `is_active` and `is_system`.
- Code finds a lookup row by its `code` or its category, never by its name or id. People rename rows.
- Money is `DECIMAL(14,2)` in the database and whole minor units in JavaScript. Time is whole minutes. Neither is ever a float.
- Dates are real `DATE` and `DATETIME` columns, `NULL` when missing. They travel as `yyyy-mm-dd` and show as `dd/mm/yyyy`. The app reads a `DATETIME` as UTC, so a database server set to another time zone shows its times shifted.

Which rows are never deleted: a lookup row in use (made inactive), an account (deactivated), a secret (its value is wiped), an issued invoice (voided). Projects and tasks are marked deleted (`deleted_at`).

## Making a migration

Each package numbers its migrations in its own two-digit block, so two packages built at once never clash:

```bash
npm run migrate:make 03 add_project_reference
```

It writes `src/db/migrations/20261210_03####_add_project_reference.sql` with the next free number of block 03. The date in front is fixed. Files run in the order of their names.

```sql
-- UP
ALTER TABLE projects ADD COLUMN reference VARCHAR(40) NULL;

-- DOWN
ALTER TABLE projects DROP COLUMN reference;
```

Both parts are required. A comment above the statement that says why helps the next reader. Name keys `idx_<table>_<what>`, `uq_<table>_<what>` and `fk_<table>_<what>`, and say what a foreign key does on delete. A full example is in [Creating and Maintaining Modules](modules.md#step-1-create-the-table).

## Running migrations

| Command | Does |
|---|---|
| `npm run migrate:up` | Runs what is pending, as one batch |
| `npm run migrate:status` | Lists every file and its state |
| `npm run migrate:down [n]` | Undoes the last batch, or the last `n`. A batch is everything one `migrate:up` applied, so it may be several files |
| `npm run migrate:fresh` | Drops every table, migrates and seeds. Refused in production |
| `npm run seed` | Runs the seeds again |

| State | Means | Do |
|---|---|---|
| `APPLIED` | done, and the file has not changed | nothing |
| `PENDING` | not run yet | `npm run migrate:up` |
| `CHANGED` | the file was edited after it ran | put its original text back; make a new migration for the change |
| `MISSING` | the file was deleted after it ran | put it back from git |

`CHANGED` and `MISSING` stop every later `migrate:up`. **Never edit or delete a migration that has been merged.** Line endings do not count as a change.

One run at a time holds a lock. A run stops at the first statement that fails, and **MySQL does not undo the statements before it**. [Troubleshooting](../runbooks/incident-troubleshooting.md#a-migration-stopped-half-way) says how to recover.

## Seeds

| Folder | Runs | Holds |
|---|---|---|
| `src/db/seeds/` | everywhere, production included | roles' privileges, lookup rows, settings |
| `src/db/seeds/demo/` | never in production | demo accounts and records |

Seeds run in the order of their names, **every time**, so they insert only what is missing: `INSERT IGNORE`, or `WHERE NOT EXISTS`. A setting someone changed is never overwritten. The privileges in the manifests are added to the database before the first seed, so a seed can grant them.

Never put an account, a password or a demo record in `src/db/seeds/` itself. The first production administrator is made with `npm run admin:create`.

Demo data that SQL cannot write goes in a `.js` file in `demo/` that exports `run(conn)`. The demo 2FA secrets are one, because they are encrypted with your own machine's key.

## Transactions

```js
await db.transaction(async (tx) => {
  const before = await repo.find(id, tx.connection, { lock: true });
  await repo.update(id, fields, userId, tx.connection);
  await audit.record(tx, actor, { action: 'UPDATE', table: 'projects', recordId: id, before, after: fields });
});
```

- Every write is in a transaction with its audit row.
- **Pass `tx.connection` to every query inside.** One without it runs on another connection, outside the transaction, and can wait for ever on a row you have locked.
- Read what you are about to change with `FOR UPDATE`, so two people saving at once wait for each other. Task numbers, a project's one active sprint and invoice numbers depend on it.
- E-mail goes out after the transaction, never inside it. The daily jobs are the exception: they record what they sent.
