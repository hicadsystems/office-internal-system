# Creating and Maintaining Modules

How to add a feature from the database to the screen, change it later, and remove it. It is a tutorial: every file is given in full, and following it once is the fastest way to learn how the system fits together.

**You will build the Notice Board**: a screen where staff post short notices. It is small, but it uses every layer a real module uses: a table, an API, privileges, a rule about who may change a record, the audit trail, a printout, a menu entry, a screen, a guide chapter and a walkthrough.

It is a throwaway. Build it on your own machine, then remove it with [Removing a module](#8-removing-a-module). Never commit it.

## Contents

1. [How a module fits together](#1-how-a-module-fits-together)
2. [Before you start](#2-before-you-start)
3. [Backend](#3-backend)
4. [Check the backend](#4-check-the-backend)
5. [Frontend](#5-frontend)
6. [Check the screen](#6-check-the-screen)
7. [Maintaining a module](#7-maintaining-a-module)
8. [Removing a module](#8-removing-a-module)
9. [Reference](#9-reference)

If a step goes wrong, see [Troubleshooting](../runbooks/incident-troubleshooting.md). It is organised by what you see.

## 1. How a module fits together

A feature is one folder on the server and one screen in the browser, joined by names:

```text
Database     src/db/migrations/20261210_WW####_create_notices.sql   the table
             src/db/seeds/NNN_notices.sql      the Developer role's privileges
Server       src/modules/notices/
               notices.module.js      the manifest: name, address, privileges
               notices.routes.js      addresses, privilege checks, the shape of an answer
               notices.service.js     rules, transactions, the audit trail
               notices.repo.js        SQL, and only SQL
               notices.printouts.js   the PDF
Browser      public/js/core/nav.js    where the screen appears
             public/js/sections/notices.js   the screen
Guide        docs/manual/notices.md   how people use it
Test         tests/e2e/notices-walkthrough.js
```

The server finds the folder by itself. There is no list of modules to edit.

The names must agree. Most problems in a new module are two names that do not match:

| Name | Notice Board value | Where it appears |
|---|---|---|
| Module key | `notices` | the folder, the manifest's file name and its `key` |
| API address | `/api/notices` | the manifest's `basePath`, the screen's `api` calls |
| Screen ID | `notices.board` | the manifest's `privileges`, `requirePrivilege(...)`, `nav.js`, `can(...)`, the seed, the guide chapter |
| Route | `notices` | `nav.js` `pattern` and `href`; the browser address is `/app.html#notices` |

The **screen ID** is the one to remember: it is the name of a privilege. If `nav.js` says `notices.bord`, everyone is told they do not have access, administrators included.

## 2. Before you start

1. The app runs on your machine with a fresh demo database. See [Local setup](setup.md).
2. You can sign in as `admin` (the password and the 2FA secret are in [Local setup](setup.md#5-sign-in)).
3. Playwright is installed on the machine, for the walkthrough. See [Testing](testing.md#playwright).

For real work there is one more step first: **the design**. A new page is drawn in `docs/design/` and approved by the owner before it is built ([CONVENTIONS.md](../../CONVENTIONS.md), *Look and feel*). The design is frozen, so a page nobody has designed is raised with the owner, never invented. The Notice Board is exempt only because you will throw it away.

## 3. Backend

### Step 1. Create the table

Each package numbers its migrations in its own two-digit block. The tutorial uses `99`, which no package has:

```bash
npm run migrate:make 99 create_notices
```

It prints the file it made, `src/db/migrations/20261210_990001_create_notices.sql`. Replace what is in it.

Create `src/db/migrations/20261210_990001_create_notices.sql`:

```sql
-- UP
-- The Notice Board: short notices staff post for everyone who may open the screen.
CREATE TABLE notices (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title       VARCHAR(120) NOT NULL,
  body        TEXT         NULL,
  priority    ENUM('normal','urgent') NOT NULL DEFAULT 'normal',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_notices_created (created_at),
  CONSTRAINT fk_notices_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_notices_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The Notice Board.';

-- DOWN
DROP TABLE notices;
```

Every table has `id`, `created_at`, `updated_at`, `created_by` and `updated_by`, and declares a foreign key for every link. [Database and migrations](database.md) has the other rules.

Apply it and look:

```bash
npm run migrate:up
npm run migrate:status
```

The new file is listed as `APPLIED`.

### Step 2. Write the manifest

The manifest tells the server the module's name, its address and the privileges it adds.

Create `src/modules/notices/notices.module.js`:

```js
'use strict';

/* The Notice Board: short notices for everyone who may open the screen. */
module.exports = {
  key: 'notices',
  label: 'Notice Board',
  basePath: '/api/notices',
  routes: './notices.routes',
  order: 500,
  privileges: [
    { screen: 'notices.board', label: 'Notice Board', actions: ['view', 'add', 'edit', 'delete'] },
  ],
};
```

- The file **must** be named after its folder: `notices/notices.module.js`. One with another name is ignored without a message.
- A privilege is a screen ID and one action: `view`, `add`, `edit`, `delete` or `approve`. The server adds new ones to the catalogue each time it starts, and gives them all to the Administrator role.

### Step 3. Write the repository

SQL lives here and nowhere else. Values go in through `?` placeholders, never by joining strings. `conn` is the transaction's connection, passed when the query belongs to a transaction.

Create `src/modules/notices/notices.repo.js`:

```js
'use strict';

/* All of the Notice Board's SQL. The person who posted a notice is read as by_... columns, for personDto. */
const db = require('../../db');

const COLUMNS = `n.id, n.title, n.body, n.priority, n.created_at, n.created_by,
       u.id AS by_id, u.username AS by_username, u.full_name AS by_full_name,
       u.photo_file AS by_photo_file, u.photo_updated_at AS by_photo_updated_at`;
const FROM = 'FROM notices n LEFT JOIN users u ON u.id = n.created_by';

// % and _ typed by a person are ordinary characters, not wildcards
const like = (text) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function where({ q }) {
  return q ? { sql: 'WHERE n.title LIKE ?', params: [like(q)] } : { sql: '', params: [] };
}

async function count(filters) {
  const w = where(filters);
  const [row] = await db.query(`SELECT COUNT(*) AS total ${FROM} ${w.sql}`, w.params);
  return Number(row.total) || 0;
}

/** The notices the filters match, newest first: one page, or every one when `paging` is null. */
async function list(filters, paging) {
  const w = where(filters);
  const limit = paging ? 'LIMIT ? OFFSET ?' : '';
  const params = paging ? [...w.params, paging.pageSize, (paging.page - 1) * paging.pageSize] : w.params;
  return db.query(`SELECT ${COLUMNS} ${FROM} ${w.sql} ORDER BY n.created_at DESC, n.id DESC ${limit}`, params);
}

async function find(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${COLUMNS} ${FROM} WHERE n.id = ?${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

async function insert(f, userId, conn) {
  const res = await db.query(
    'INSERT INTO notices (title, body, priority, created_by, updated_by) VALUES (?, ?, ?, ?, ?)',
    [f.title, f.body, f.priority, userId, userId],
    conn
  );
  return res.insertId;
}

async function update(id, f, userId, conn) {
  await db.query('UPDATE notices SET title = ?, body = ?, priority = ?, updated_by = ? WHERE id = ?', [f.title, f.body, f.priority, userId, id], conn);
}

async function remove(id, conn) {
  await db.query('DELETE FROM notices WHERE id = ?', [id], conn);
}

module.exports = { count, list, find, insert, update, remove };
```

### Step 4. Write the service

The service checks what was typed, decides who may do what, and saves a change and its audit row in one transaction. It never sees `req` or `res`. It throws errors from `src/shared/errors.js`, and the error middleware turns them into answers.

A privilege opens a screen. **The service decides records**: here, a person changes their own notices and an administrator changes anyone's.

Create `src/modules/notices/notices.service.js`:

```js
'use strict';

/*
 * The Notice Board's rules. Anyone with the add privilege posts; a person edits their own notices, an administrator
 * anyone's; deleting needs the delete privilege, which only administrators hold.
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const { pageOf } = require('../../shared/paging');
const { personDto } = require('../../shared/person');
const { checkLines } = require('../../shared/printouts');
const { validationError, notFound, forbidden } = require('../../shared/errors');
const repo = require('./notices.repo');

const PRIORITIES = ['normal', 'urgent'];

const filtersOf = (query) => ({ q: String(query.q || '').trim().slice(0, 100) });
const mayEdit = (row, ctx) => ctx.fullAccess || row.created_by === ctx.userId;
const auditOf = (f) => ({ title: f.title, body: f.body, priority: f.priority });

function toItem(row, ctx) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    priority: row.priority,
    postedOn: row.created_at.toISOString().slice(0, 10),
    postedBy: personDto(row, { prefix: 'by_' }),
    canEdit: mayEdit(row, ctx),
  };
}

function idOf(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw notFound('Notice not found.');
  return id;
}

/** The clean fields, or a 422 with a message for each wrong one (the form shows them under the fields). */
function parse(body) {
  const f = {
    title: String(body.title ?? '').trim(),
    body: String(body.body ?? '').trim() || null,
    priority: String(body.priority || 'normal'),
  };
  const errors = {};
  if (!f.title) errors.title = 'Enter a title.';
  else if (f.title.length > 120) errors.title = 'Use at most 120 characters.';
  if (f.body && f.body.length > 2000) errors.body = 'Use at most 2,000 characters.';
  if (!PRIORITIES.includes(f.priority)) errors.priority = 'Pick Normal or Urgent.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

async function list(query, ctx) {
  const { page, pageSize } = pageOf(query);
  const filters = filtersOf(query);
  const total = await repo.count(filters);
  const rows = await repo.list(filters, { page, pageSize });
  return { items: rows.map((r) => toItem(r, ctx)), page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Every notice the filters match, for the printout: counted first, so a list that is too long is refused at once. */
async function printRows(query, ctx) {
  const filters = filtersOf(query);
  checkLines(await repo.count(filters));
  return { filters, items: (await repo.list(filters, null)).map((r) => toItem(r, ctx)) };
}

async function get(rawId, ctx) {
  const row = await repo.find(idOf(rawId));
  if (!row) throw notFound('Notice not found.');
  return toItem(row, ctx);
}

async function create(body, ctx) {
  const f = parse(body);
  const id = await db.transaction(async (tx) => {
    const newId = await repo.insert(f, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'notices', recordId: newId, after: auditOf(f) });
    return newId;
  });
  return get(id, ctx);
}

async function update(rawId, body, ctx) {
  const id = idOf(rawId);
  const f = parse(body);
  await db.transaction(async (tx) => {
    const before = await repo.find(id, tx.connection, { lock: true });
    if (!before) throw notFound('Notice not found.');
    if (!mayEdit(before, ctx)) throw forbidden('Only the person who posted a notice, or an administrator, changes it.', 'NOT_THE_AUTHOR');
    await repo.update(id, f, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'notices', recordId: id, before: auditOf(before), after: auditOf(f) });
  });
  return get(id, ctx);
}

async function remove(rawId, ctx) {
  const id = idOf(rawId);
  await db.transaction(async (tx) => {
    const before = await repo.find(id, tx.connection, { lock: true });
    if (!before) throw notFound('Notice not found.');
    await repo.remove(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'notices', recordId: id, before: auditOf(before) });
  });
  return { id, deleted: true };
}

module.exports = { list, printRows, get, create, update, remove };
```

What to copy into your own modules:

- **The page size** comes from `pageOf`, never a number of your own. Every list is 10 a page.
- **A person** leaves the server through `personDto`, so their photo shows wherever they do.
- **`before` is read with a lock**, inside the transaction that changes it.
- **The audit row is in the same transaction**, through `tx`. If either fails, neither is saved.

### Step 5. Write the printout

A plain list prints with the template every Static Table uses, `static-table-list`. A new layout would be a new template, which is designed and approved first ([CONVENTIONS.md](../../CONVENTIONS.md), *Printouts*).

Create `src/modules/notices/notices.printouts.js`:

```js
'use strict';

/* The Notice Board's printout: the notices the search matches, not paged, on the shared list template. */
const printouts = require('../../shared/printouts');
const service = require('./notices.service');

async function printNotices(query, ctx, generatedBy) {
  const { filters, items } = await service.printRows(query, ctx);
  const buffer = await printouts.renderPdf('static-table-list', {
    title: 'Notice Board',
    subtitle: `${items.length} ${items.length === 1 ? 'notice' : 'notices'} | Printed ${await printouts.today()}`,
    generatedBy,
    filters: [{ label: 'Search', value: filters.q }],
    table: {
      columns: [
        { label: 'No', kind: 'index', w: '6%' },
        { label: 'Title', key: 'title', kind: 'name' },
        { label: 'Priority', key: 'priority', w: '14%' },
        { label: 'Posted By', key: 'by', w: '24%' },
        { label: 'Posted', key: 'on', kind: 'date', w: '16%' },
      ],
      rows: items.map((n) => ({
        title: n.title,
        priority: n.priority === 'urgent' ? 'Urgent' : 'Normal',
        by: n.postedBy ? n.postedBy.fullName : '',
        on: n.postedOn,
      })),
    },
  });
  return { buffer, fileName: 'OIS_notices.pdf' };
}

module.exports = { printNotices };
```

### Step 6. Write the routes

A route reads the request, calls the service and sends the answer. Every route names the privilege it needs: the server refuses to start when one does not. Express 5 passes a rejected promise to the error handler by itself, so an `async` handler goes straight in, with no wrapper.

Create `src/modules/notices/notices.routes.js`:

```js
'use strict';

/*
 *   GET    /api/notices?q=&page=   10 a page, newest first          (notices.board view)
 *   GET    /api/notices/print?q=   every match, as a PDF            (notices.board view)
 *   GET    /api/notices/:id                                         (notices.board view)
 *   POST   /api/notices            { title, body, priority }        (notices.board add)
 *   PUT    /api/notices/:id        the author or an administrator   (notices.board edit)
 *   DELETE /api/notices/:id                                         (notices.board delete)
 */
const express = require('express');
const service = require('./notices.service');
const { printNotices } = require('./notices.printouts');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const BOARD = (action) => requirePrivilege('notices.board', action);
const ctx = (req) => ({ actor: req.actor, userId: req.user.id, fullAccess: !!req.user.fullAccess });
// a key given twice in the address arrives as an array: keep only text
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

router.get('/', BOARD('view'), async (req, res) => {
  const r = await service.list(query(req), ctx(req));
  res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages } });
});

// before /:id, or "print" would be read as an id
router.get('/print', BOARD('view'), async (req, res) => {
  sendPdf(res, await printNotices(query(req), ctx(req), req.user.fullName));
});

router.get('/:id', BOARD('view'), async (req, res) => {
  res.json({ data: await service.get(req.params.id, ctx(req)) });
});

router.post('/', BOARD('add'), async (req, res) => {
  res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) });
});

router.put('/:id', BOARD('edit'), async (req, res) => {
  res.json({ data: await service.update(req.params.id, req.body || {}, ctx(req)) });
});

router.delete('/:id', BOARD('delete'), async (req, res) => {
  res.json({ data: await service.remove(req.params.id, ctx(req)) });
});

module.exports = router;
```

### Step 7. Give the Developer role its privileges

The Administrator has every privilege already. The seed gives the Developer role its own. Seeds run in the order of their names and run again every time, so they insert only what is missing.

Create `src/db/seeds/099_notices.sql`:

```sql
-- The Notice Board: every Developer reads it, posts, and edits what they posted (the service decides which).
-- Deleting is the administrators' alone.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON p.screen = 'notices.board' AND p.action IN ('view', 'add', 'edit')
 WHERE r.name = 'Developer';
```

Demo rows, if you want some, go in `src/db/seeds/demo/`, which never runs in production.

```bash
npm run seed
```

### Step 8. Start the server

Modules are read once, when the server starts. Stop it and start it again, then ask for the new address without signing in:

```bash
curl -i http://localhost:3000/api/notices
```

`401` is right: the module is there and it is guarded. `404` with `Endpoint not found` means it is not mounted: check the manifest's file name, and that you restarted. If the server does not start, its message names the file and the problem ([Troubleshooting](../runbooks/incident-troubleshooting.md#the-app-will-not-start)).

## 4. Check the backend

Check the API before drawing a screen. If something is wrong now, it is the server.

Every module has a walkthrough: a script that signs in through a real browser and checks the rules, then the screens. Write the first half now. `t.api` sends a request from the page with its session and the `X-Requested-With: ois` header, which the server requires on every change.

Create `tests/e2e/notices-walkthrough.js`:

```js
#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the Notice Board: the rules, the privileges, the audit rows and the printout through the API; then
 * the list, New Notice, Edit, Print and Delete on screen, at 1440 and 390 px, light and dark.
 *
 *   npm run migrate:fresh
 *   npm start
 *   NODE_PATH=$(npm root -g) node tests/e2e/notices-walkthrough.js
 */
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const who = (username, password) => ({ username, password });
const ADMIN = who('admin', 'Admin123');
const LEAD = who('lead1', 'Lead1234');
const DEV = who('dev1', 'Dev12345');

async function api(admin, lead, dev) {
  section('The rules');
  const anyone = await fetch(`${BASE}/api/notices`);
  check(anyone.status === 401, 'nobody reads the board without signing in (401)');
  const bad = await t.api(dev, 'POST', '/api/notices', { title: ' ', priority: 'loud' });
  check(bad.status === 422 && bad.body.error.fields.title && bad.body.error.fields.priority, 'an empty title and a wrong priority are refused, each with its message (422)');
  const forged = await t.api(dev, 'POST', '/api/notices', { title: 'Forged' }, { csrf: false });
  check(forged.status === 403 && forged.body.error.code === 'CSRF', 'a change without the app\'s header is refused (403 CSRF)');
  const made = await t.api(dev, 'POST', '/api/notices', { title: 'Office closed on Friday', body: 'Back on Monday.', priority: 'urgent' });
  const notice = made.body.data;
  check(made.status === 201 && notice.canEdit && notice.postedBy.fullName && 'photoUrl' in notice.postedBy, 'a Developer posts a notice, and it says who posted it');

  section('Who may change it');
  const read = await t.api(lead, 'GET', `/api/notices/${notice.id}`);
  check(read.status === 200 && read.body.data.canEdit === false, 'another Developer reads it and may not edit it');
  const other = await t.api(lead, 'PUT', `/api/notices/${notice.id}`, { title: 'Changed' });
  check(other.status === 403 && other.body.error.code === 'NOT_THE_AUTHOR', 'and is refused when they try (403 NOT_THE_AUTHOR)');
  const own = await t.api(dev, 'PUT', `/api/notices/${notice.id}`, { title: 'Office closed on Friday', priority: 'normal' });
  check(own.status === 200 && own.body.data.priority === 'normal', 'the author edits their own');
  const byAdmin = await t.api(admin, 'PUT', `/api/notices/${notice.id}`, { title: 'Office closed this Friday', priority: 'normal' });
  check(byAdmin.status === 200, 'an administrator edits anyone\'s');
  const noDelete = await t.api(dev, 'DELETE', `/api/notices/${notice.id}`);
  check(noDelete.status === 403 && noDelete.body.error.code === 'FORBIDDEN', 'a Developer may not delete (403)');

  section('The list and the printout');
  for (let i = 1; i <= 11; i += 1) await t.api(admin, 'POST', '/api/notices', { title: `Notice ${i}` });
  const first = await t.api(admin, 'GET', '/api/notices?page=1');
  check(first.body.data.length === 10 && first.body.meta.total === 12 && first.body.data[0].title === 'Notice 11', 'the list is 10 a page, newest first');
  const found = await t.api(admin, 'GET', '/api/notices?q=friday');
  check(found.body.meta.total === 1, 'the search finds one by its title');
  const pdf = await admin.evaluate(async () => {
    const res = await fetch('/api/notices/print', { credentials: 'same-origin' });
    return { status: res.status, type: res.headers.get('content-type'), start: (await res.text()).slice(0, 5) };
  });
  check(pdf.status === 200 && pdf.type === 'application/pdf' && pdf.start === '%PDF-', 'Print answers a PDF');

  section('The audit trail');
  const gone = await t.api(admin, 'DELETE', `/api/notices/${notice.id}`);
  const missing = await t.api(admin, 'GET', `/api/notices/${notice.id}`);
  check(gone.status === 200 && missing.status === 404, 'an administrator deletes it, and it is gone (404)');
  const trail = await t.api(admin, 'GET', `/api/audit?table=notices&record=${notice.id}`);
  // the filter finds every id that contains the text (10 for 1), so keep this record's own rows
  const rows = trail.body.data.filter((r) => r.recordId === String(notice.id)).map((r) => r.action);
  check(rows.join() === 'DELETE,UPDATE,UPDATE,INSERT', 'every change left its row, newest first', rows.join());
}

async function screens() {
  // written in section 6
}

(async () => {
  const started = Date.now();
  const browser = await t.launch();
  try {
    const pages = [];
    for (const person of [ADMIN, LEAD, DEV]) {
      const { page } = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 422]);
      await t.signIn(page, person);
      pages.push(page);
    }
    await api(...pages);
    await screens(browser);
  } finally {
    await browser.close();
  }
  t.finish(started);
})().catch((err) => { console.error(err); process.exit(1); });
```

Run it on a fresh database, with the app running:

```bash
npm run migrate:fresh
NODE_PATH=$(npm root -g) node tests/e2e/notices-walkthrough.js
```

On Windows, in PowerShell: `$env:NODE_PATH = npm root -g; node tests/e2e/notices-walkthrough.js`.

It ends with `14 passed, 0 failed`.

## 5. Frontend

`public/` has two HTML pages that matter here, the sign-in page and the shell. **A screen is not an HTML file.** It is a JavaScript function that draws into the shell ([Frontend](frontend.md#how-a-screen-is-served)). A new screen is an entry in `nav.js` and one file.

### Step 9. Add the page to `nav.js`

Open `public/js/core/nav.js`.

**The menu.** In `AREAS`, find the `work` area and add this after its last module, Team Time:

```js
      { key: 'notices', label: 'Notice Board', short: 'Notices', icon: 'bell', href: 'notices', tabs: [] },
```

**The page.** In `PAGES`, add this after the line for `time/team`:

```js
  { pattern: 'notices', module: 'notices', title: 'Notice Board', subtitle: 'Short notices for everyone in the office', short: 'Notices', screen: 'notices.board', view: { file: 'notices.js', mount: 'mountNotices' } },
```

- `screen` is the screen ID, exactly as in the manifest.
- `icon` must be in the sprite (`bell` is). See [Adding an icon](frontend.md#adding-an-icon).
- `view.file` is a file in `public/js/sections/`, and `view.mount` the function it exports.

### Step 10. Write the screen

Create `public/js/sections/notices.js`:

```js
/*
 * notices (notices.board): the Notice Board. Notices 10 a page from the server, newest first, with a search and Print.
 * New Notice needs the add privilege and Delete the delete one; the server says of each notice whether this person may
 * edit it (canEdit), and one they may not opens read-only.
 *
 *   mountNotices(outlet, { info })   (the page's `view` in core/nav.js)
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { formatDisplayDate } from '../core/dates.js';
import { h } from '../ui/html.js';
import { INPUT } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { pill } from '../ui/pill.js';
import { facts } from '../ui/facts.js';
import { field, textInput, selectInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';

const SCREEN = 'notices.board';
const priorityPill = (n) => (n.priority === 'urgent' ? pill('Urgent', 'error') : pill('Normal', 'neutral'));
const nameOf = (n) => (n.postedBy ? n.postedBy.fullName : '-');

export async function mountNotices(outlet, { info } = {}) {
  const params = (extra = {}) => new URLSearchParams({ q: tb.values().q || '', ...extra });

  const print = button({
    label: 'Print',
    icon: 'printer',
    variant: 'blue',
    onClick: () => openPdfPreview({ url: `/api/notices/print?${params()}`, title: 'Notice Board', filename: 'OIS_notices.pdf' }),
  });
  const add = can(SCREEN, 'add') ? button({ label: 'New Notice', icon: 'plus', variant: 'primary', onClick: () => noticeForm(null) }) : null;

  const tb = toolbar({
    search: { placeholder: 'Search notices', name: 'q' },
    noun: ['notice', 'notices'],
    onChange: () => list.reload({ resetPage: true }),
  });

  const list = listView({
    columns: [
      { key: 'postedOn', label: 'Posted', render: (n) => formatDisplayDate(n.postedOn) },
      { key: 'title', label: 'Title' },
      {
        key: 'postedBy',
        label: 'Posted By',
        render: (n) => h('span', { className: 'flex items-center gap-2' }, [n.postedBy ? avatar({ person: n.postedBy, size: 'xs' }) : null, nameOf(n)]),
      },
      { key: 'priority', label: 'Priority', render: priorityPill },
    ],
    load: ({ page }) => api.get(`/api/notices?${params({ page: String(page) })}`),
    onPick: (n) => openNotice(n),
    card: {
      avatar: (n) => n.postedBy,
      title: (n) => n.title,
      subtitle: (n) => `${nameOf(n)} · ${formatDisplayDate(n.postedOn)}`,
      aside: priorityPill,
    },
    empty: { icon: 'bell', title: 'No Notices Found', text: 'Post one with New Notice.' },
    onLoaded: ({ meta }) => tb.setCount(meta.total),
  });

  outlet.replaceChildren(pageHeader({ title: info.title, subtitle: info.subtitle, actions: [print, add].filter(Boolean) }), tb.el, list.el);

  function openNotice(n) {
    const dlg = openDialog({
      title: n.title,
      size: 'md',
      body: facts([['Notice', n.body], ['Priority', priorityPill(n)], ['Posted By', nameOf(n)], ['Posted', formatDisplayDate(n.postedOn)]]),
    });
    dlg.setFooter([
      can(SCREEN, 'delete') ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove(n, dlg) }) : null,
      button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() }),
      n.canEdit ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => { dlg.close(); noticeForm(n); } }) : null,
    ].filter(Boolean));
  }

  async function remove(n, dlg) {
    const ok = await confirmDialog({ title: 'Delete Notice', message: `Delete "${n.title}"? This cannot be undone.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await api.del(`/api/notices/${n.id}`);
      dlg.close();
      list.reload();
      toast('Notice deleted.');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function noticeForm(n) {
    const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Title *', control: textInput({ name: 'title', value: n ? n.title : '', maxlength: '120' }) }),
      field({
        label: 'Priority',
        control: selectInput({ name: 'priority', placeholder: null, value: n ? n.priority : 'normal', options: [{ value: 'normal', label: 'Normal' }, { value: 'urgent', label: 'Urgent' }] }),
      }),
      field({ label: 'Notice', optional: true, control: h('textarea', { name: 'body', rows: '4', maxlength: '2000', className: `${INPUT} phone:h-auto`, text: n ? n.body || '' : '' }) }),
    ]);
    const dlg = openDialog({ title: n ? 'Edit Notice' : 'New Notice', size: 'md', body: form, initialFocus: 'input[name="title"]' });
    const save = button({ label: n ? 'Save' : 'Post Notice', icon: 'check', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    const value = (name) => form.querySelector(`[name="${name}"]`).value;

    async function submit() {
      clearFieldErrors(form);
      save.disabled = true;
      const body = { title: value('title'), priority: value('priority'), body: value('body') };
      try {
        if (n) await api.put(`/api/notices/${n.id}`, body);
        else await api.post('/api/notices', body);
        dlg.close();
        list.reload({ resetPage: !n });
        toast(n ? 'Notice saved.' : 'Notice posted.');
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message, 'error');
      }
    }
  }
}
```

What to copy:

- **Draw with the kit** in `public/js/ui/`. It holds the look, both themes, the phone layout and the touch sizes. `docs/design/components.md` lists every part.
- **Text goes in as text**, through `h()`, never `innerHTML`.
- **A person is `avatar({ person })`**, never initials drawn by hand.
- **The server's messages** go under their fields with `setFieldErrors`.
- **Hiding a button is a courtesy, not security.** The route and the service refuse.

### Step 11. Rebuild the CSS

```bash
npm run css:build
```

It adds any class the build has not seen before. Commit `public/css/output.css` when it changes. A new icon needs `npm run icons:build` too ([Frontend](frontend.md#generated-files)).

### Step 12. Write its part of the guide

Every screen has a section in the User Guide. `npm run guide:check` fails, and names the screen, until it does. `docs/manual/README.md` says how to write one and how to take its pictures.

Create `docs/manual/notices.md`:

```md
---
title: Notice Board
summary: Read the office's notices, and post your own.
order: 85
module: notices
---

## Notice Board {#notices-page screen=notices.board}

[Notice Board](#notices) lists the office's notices, newest first.

### Post a notice {#notices-post needs="notices.board add"}

1. Open [Notice Board](#notices).
2. Press **New Notice**.
3. Type a **Title**, choose the **Priority**, and type the **Notice** if it needs more words.
4. Press **Post Notice**.
```

```bash
npm run guide:check
```

The guide's own walkthrough counts the chapters, so a new chapter changes the `13` in `tests/e2e/guide-walkthrough.js`.

## 6. Check the screen

Reload the app (the browser reads the changed files; if a banner says a new version is ready, press Reload). Sign in as `admin`:

1. **Notice Board** is in the menu, under Work.
2. **New Notice**, then **Post Notice** with no title: "Enter a title." shows under the field.
3. Post one, open it, edit it, delete it.
4. **Print** opens the PDF in the app's preview.
5. Look at it 390 px wide, and in the dark theme. Nothing is cut off and nothing scrolls sideways.

Then write the second half of the walkthrough. In `tests/e2e/notices-walkthrough.js`, replace the empty `screens` function with:

```js
async function screens(browser) {
  section('On screen');
  for (const [viewport, theme] of [[DESKTOP, 'light'], [DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const { context, page, errors, phone } = await t.open(browser, { viewport, theme }, [422]);
    const where = `${phone ? 'phone' : 'desktop'}, ${theme}`;
    await t.useTheme(context, theme);
    await t.signIn(page, ADMIN);
    await page.goto(`${BASE}/app.html#notices`);
    const row = (title) => page.locator(phone ? '#app-main button' : '#app-main tbody tr').filter({ hasText: title }).first();
    await row('Notice 11').waitFor();
    const list = await t.layoutIssues(page);
    check(!list.length && await t.noSideScroll(page), `${where}: the list fits`, list.join('; '));

    await page.getByRole('button', { name: 'New Notice' }).click();
    const form = t.dialogOf(page);
    await t.footBtn(form, 'Post Notice').click();
    await form.getByText('Enter a title.').waitFor();
    const dialog = await t.layoutIssues(page);
    check(!dialog.length, `${where}: New Notice says what is missing, under its field`, dialog.join('; '));

    if (!phone && theme === 'light') {
      await form.locator('input[name="title"]').fill('Fire drill at noon');
      await t.footBtn(form, 'Post Notice').click();
      await row('Fire drill at noon').click();
      await t.footBtn(t.dialogOf(page), 'Edit').click();
      await t.dialogOf(page).locator('input[name="title"]').fill('Fire drill at one');
      await t.footBtn(t.dialogOf(page), 'Save').click();
      await row('Fire drill at one').waitFor();
      check(true, 'a notice is posted and edited');

      await page.getByRole('button', { name: 'Print', exact: true }).click();
      await t.dialogOf(page).getByText(/\d+ pages?/).first().waitFor({ timeout: 60000 });
      check(true, 'Print opens the preview with its pages');
      await t.footBtn(t.dialogOf(page), 'Close').click();

      await row('Fire drill at one').click();
      await t.footBtn(t.dialogOf(page), 'Delete').click();
      await t.footBtn(t.dialogOf(page), 'Delete').click();
      await page.getByText('Notice deleted.').waitFor();
      check(await row('Fire drill at one').count() === 0, 'and deleted');
    }
    check(!errors.length, `${where}: no browser errors`, errors.join('; '));
    await context.close();
  }
}
```

Run it again on a fresh database. It ends with `29 passed, 0 failed`.

For a real package, run every other walkthrough and `npm run checks` too ([Testing](testing.md)).

## 7. Maintaining a module

### Add a field

Example: notices that stay at the top.

1. **A new migration**, never a change to a merged one: `npm run migrate:make 99 add_notices_pinned`, with `ALTER TABLE notices ADD COLUMN pinned TINYINT(1) NOT NULL DEFAULT 0;` under `-- UP` and `ALTER TABLE notices DROP COLUMN pinned;` under `-- DOWN`.
2. **The repository**: the column in `COLUMNS`, `insert` and `update`.
3. **The service**: `toItem`, `parse` and `auditOf`. A field left out of `auditOf` never reaches the audit trail.
4. **The screen**: the form's field, and a column if the list shows it.
5. **The walkthrough and the guide's chapter.** Restart the server.

### Add a screen or an action

- **A screen**: its privilege in the manifest, its routes, its page in `nav.js`, its section file, its grants in the seed, its section in the guide.
- **An action**: add it to the screen's `actions`, guard its route, check `can(screen, action)` in the screen, and grant it in the seed. Restart the server, which adds it to the catalogue.
- A role that people already use is changed in **Administration > Roles**. It applies at each person's next request.

### Add other things a module can have

| To add | Do this | A real one to read |
|---|---|---|
| A **daily job** | `src/modules/<m>/<m>.jobs.js` calling `register('<m>.<job>', run)`. `run({ today, tx, actor })` works through `tx`. It is found by itself and runs from cron, never on a timer | `src/modules/sprints/sprints.jobs.js` |
| An **export** | `<m>.exports.js` with `exporter`, a route sending it with `sendExport`, and `exportButton` on the screen. It uses the list's own query, not paged | `src/modules/projects/projects.exports.js` |
| A **setting** | its row in the seed (`INSERT IGNORE`) and its entry in `src/modules/settings/settings.groups.js`; read it with `settings.number(key)` or `settings.get(key)` | `src/db/seeds/009_time.sql` |
| A **Static Table** | the migration, an entry in `tables.config.js`, one in `TABLES` in `nav.js`, one in `lookups.repo.js`, and its seed rows | `ref_payment_method` |
| An **e-mail** | `mail.send(...)` after the transaction commits, so a mail failure never undoes the change | `src/modules/tasks/tasks.mail.js` |
| Something **secret** | nothing: a credential belongs in the vault. Read [CONVENTIONS.md](../../CONVENTIONS.md), *The vault* | |

### Never

- Edit or delete a migration that has been applied anywhere but your own machine.
- Rename a screen ID in place. Roles hold it by that name. Add the new one, move the grants in a migration, then retire the old.
- Rely on a hidden button. Guard the route, and decide the record in the service.

## 8. Removing a module

### The throwaway, on your own machine

1. Undo what you changed in `public/js/core/nav.js`, and `public/css/output.css` if it changed (`git checkout -- <file>`).
2. Delete what you made: `src/modules/notices/`, `public/js/sections/notices.js`, `src/db/seeds/099_notices.sql`, `src/db/migrations/20261210_990001_create_notices.sql`, `docs/manual/notices.md` and `tests/e2e/notices-walkthrough.js`.
3. `npm run migrate:fresh`, and restart the server.

`git status` then shows nothing left over.

### A module that has been released

Its table, its privileges and the roles' grants stay in the database when its code goes. Take them out with a migration, which works on every copy of the database:

1. Back up: `npm run cron:backup`.
2. Make a migration in your package's block:

   ```sql
   -- UP
   -- The Notice Board is retired: its privileges (the roles' grants go with them) and its table.
   DELETE FROM privileges WHERE screen = 'notices.board';
   DROP TABLE notices;

   -- DOWN
   -- What was dropped comes back only from a backup (docs/runbooks/database-recovery.md).
   SELECT 1;
   ```

3. Remove its folder, its section file, its lines in `nav.js`, its seed files, its chapter and its walkthrough.
4. **Keep its old migrations.** They are the history, and the migrator refuses to run when one is missing.
5. `npm run migrate:up`, and restart. `GET /api/notices` answers `404`.

The audit trail keeps the module's rows. It is never edited.

## 9. Reference

### The manifest

| Field | Meaning |
|---|---|
| `key` | The folder's name |
| `label` | Its name in Roles |
| `basePath` | Where its routes are; starts with `/api/` |
| `routes` | The routes file, relative to the manifest |
| `order` | Its place in the catalogue; lower comes first (default 100) |
| `privileges` | `[{ screen, label, actions }]` |
| `public` | `true` only for a module that guards its own routes (`auth`, `profile`, `guide`). It departs from a rule, so it is stated |

### Guards

| Guard | From | Lets through |
|---|---|---|
| `requireAuth` | `src/middleware/auth.js` | a signed-in person whose session is not locked and whose setup is finished |
| `requirePrivilege(screen, action)` | `src/middleware/access.js` | a person holding that privilege |
| `requireAnyPrivilege([[screen, action], ...])` | the same | a person holding any one of them |
| `requireConfirmed(minutes)` | `src/middleware/auth.js` | a person who confirmed their password or a 2FA code that recently |

### Errors

| Helper in `src/shared/errors.js` | Status | Code |
|---|---|---|
| `badRequest(message)` | 400 | `BAD_REQUEST` |
| `unauthorized(message)` | 401 | `UNAUTHORIZED` |
| `forbidden(message, code)` | 403 | `FORBIDDEN`, or your own |
| `notFound(message)` | 404 | `NOT_FOUND` |
| `conflict(message, code, fields)` | 409 | `CONFLICT`, or your own |
| `validationError(message, fields)` | 422 | `VALIDATION_ERROR` |

Write the message for the person who will read it on screen. Never put a password, a code or a secret in one.

### Shared helpers

| Need | Use |
|---|---|
| SQL, a transaction | `db.query(sql, params, conn)`, `db.transaction(async (tx) => ...)` |
| An audit row | `audit.record(tx, actor, { action, table, recordId, before, after })` |
| The page asked for | `pageOf(query)` in `src/shared/paging.js` |
| A person or a project in an answer | `personDto(row)`, `projectDto(row)` in `src/shared/` |
| A person's place on a project | `projectsService.roleOf(userId, projectId)`: `'lead'`, `'member'` or `null` |
| A setting | `settings.number(key)`, `settings.get(key)` |
| A PDF | `renderPdf`, `checkLines`, `sendPdf`, `today` in `src/shared/printouts` |

### Where to look next

- Small modules to read: `src/modules/audit/` (a filtered list), `src/modules/lookups/` (the smallest), and clients in `src/modules/projects/projects.clients.js` with `public/js/sections/clients.js` (add, edit, delete).
- [Frontend](frontend.md), [Database and migrations](database.md), [Testing](testing.md).
- [CONVENTIONS.md](../../CONVENTIONS.md): the binding rules.
