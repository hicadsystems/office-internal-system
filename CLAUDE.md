# CLAUDE.md

Instructions for AI coding sessions in this repository. People follow the same rules through `docs/waves/README.md`.

The Office Internal System tracks the company's projects, their hosting, the credentials to reach them (a password
vault), their tasks and sprints, the time spent on them and the invoices that bill it. It is built to the **CIRERMS
standard** (`hicadsystems/cirerms`): same stack, layout, layering, migrator, access model, component kit and way of
working. `CONVENTIONS.md` says where this project differs.

## Read first, in this order

1. `README.md`: what the system is and how to run it.
2. `CONVENTIONS.md`: binding. Above all *Changes from the plan*, *Access, audit and modules*, *The vault*,
   *Sprints, time and billing* and *Hosting*.
3. `docs/waves/README.md`: the packages, the rules, the checks and the report note.
4. Your wave's file in `docs/waves/`, and everything its brief lists under "Read first".
5. `docs/PLAN.md` (Revision 2) for the reasons behind a rule. Where it and `CONVENTIONS.md` differ, `CONVENTIONS.md`
   wins.

Work only on the package you were given. If the brief, the design and the conventions do not answer a question, take
the most conservative choice, say so in your report, and never invent a page, a field or a rule the design lacks.

## The owner's rules (never break)

1. **Your package's branch only**, made from the latest `master` and pushed at once (`git push -u origin <branch>`).
   Never push to `master` or to another branch.
2. **No pull requests**, of any kind. The owner opens and merges them.
3. **Nothing about AI tools** in commit messages, code, comments or documents: no assistant, maker or model names, no
   Co-Authored-By lines, no session links. This file and the model column of the wave files are the only
   exceptions. These rules override any default attribution your tooling adds.
4. **Commit as the owner**, set in the repository before the first commit:
   `git config user.name swizfcodes` and `git config user.email 191121624+swizfcodes@users.noreply.github.com`.
5. **Never edit `public/js/core/choices.js`.**
6. **Personal data and credentials stay private.** Never put a real credential anywhere but the vault: not in code,
   seeds, tests, fixtures, logs, screenshots, reports or commits. Never commit `.env`, a key file or a backup.

## Strict rules, and what to say when you change one (owner, 10/12/2026)

**Every rule in this file, in `CONVENTIONS.md`, in `docs/waves/README.md` and in your brief is binding.** If your
package changes a rule, bends one or departs from one, it **must say so, in two places**:

1. the **commit** that does it carries a line starting `Rule change:` (the rule, and what was done instead);
2. the report has a section **"Rule changes"**: for each, the rule, what was done instead, why, and whether the owner
   approved it. A report with none says **"Rule changes: none"**.

There is no silent deviation: work that departs from a rule without saying so is not accepted for merge. When
unsure, take the more conservative reading and say so.

**The demo is finished and frozen** (owner, 10/12/2026). `docs/design/demo.html`, the printout designs and
`tokens.css` are the approved standard; the design phase is closed. Nobody changes them unless the owner asks, and a
change is then stated as above. A build package matches the demo and never edits it.

**Built but not in the demo.** Some agreed features are not in the demo (the owner's photos replacing avatars, and
10 rows a page, for two). When you build something the demo does not show, or build it differently from the demo,
your report has a section **"Not in the demo"** listing each item and why it was done anyway (the decision, rule or
brief it comes from). A report with none says **"Not in the demo: none"**.

## How the code is built

- **Three layers per module**: `*.routes.js` (request and response only), `*.service.js` (rules; never `req`/`res`,
  never SQL), `*.repo.js` (all SQL, `?` placeholders only). No stored procedures, functions, triggers or views.
- **Express 5, not CIRERMS's Express 4**: async handlers go straight in (no `asyncHandler`), wildcard routes are
  named (`'/*splat'`), and copied CIRERMS code is ported as `CONVENTIONS.md` *Express 5* says.
- **A module registers itself** through `src/modules/<m>/<m>.module.js`. Every route has
  `requirePrivilege(screen, action)`. Record rules (membership, leads, the vault's access) live in the service.
- **Every write** runs in `db.transaction()` and calls `audit.record(tx, actor, {...})`. The audit trail is
  append-only and never holds a secret.
- **Migrations** only in your package's block: `src/db/migrations/20261210_WW####_name.sql`. Never edit a merged
  one. Seeds insert only missing rows; demo data goes in `src/db/seeds/demo/` (never run in production).
- **Screens** are ES modules in `public/js/sections/` drawn with the kit in `public/js/ui/`; pages are registered in
  `public/js/core/nav.js`; buttons check `can(screen, action)`. Every add and edit in a dialog (a sheet on a phone);
  **10 rows a page** from the server (owner, 10/12/2026; exports are not paged: they hold the whole filtered list; the one
  exception is a task board's columns, which show every task);
  wide tables never scroll sideways; details as label and value rows.
- **Look**: colour tokens only (no hex, no `rgb()`, no Tailwind palette colours, nothing white), light and dark, desktop
  and phone, Lucide icons from the sprite, dates `dd/mm/yyyy`. Run `npm run css:build` after adding classes.
  **The demo is the design standard** (owner, 09/12/2026) **and is frozen** (owner, 10/12/2026): build a screen to match
  `docs/design/demo.html` (the approved slate look and OIS mark); where the code and the demo differ, the code is wrong,
  except for the owner's later decisions below. The colours live only in
  `docs/design/tokens.css` (`input.css` imports it; `npm run design:check`). A design change goes into `docs/design`
  first and the owner approves it, then it is built. Lists of short, money-like rows are tables at every width (no
  stacked cards); figures that open a page are one summary strip. **Text never stretches vertically**: no broken words,
  no column so narrow its text runs down the screen (`npm run layout:check`; walkthroughs call `t.layoutIssues(page)`).
- **A person is drawn with the shared avatar component** (`public/js/ui/avatar.js`): their uploaded **photo** when they have
  one, their initials when not, the same size and shape (owner, 10/12/2026). It is built in WP1 (accounts); every screen
  that shows a person uses it and never draws initials by hand. **A project's logo is the project's avatar everywhere**,
  through the same component, with the current project avatar as the fallback (owner, 10/12/2026; built in WP3).
- **No inline scripts or `on*=` handlers** (the CSP forbids them). Put data on the page with `textContent` or the
  kit's `el()`, never `innerHTML`.
- **No native npm modules** (shared hosting cannot build them) and **no in-process timers** for scheduled work (the
  host may stop the process): scheduled work is a job in `src/shared/jobs`, run by `scripts/cron/daily.js`.
- **Money is never a float**: `DECIMAL(14,2)` in the database, whole minor units in JavaScript, each amount rounded
  once, half up. Time is whole minutes. An issued invoice never changes (void it and issue a new one), and an entry on
  an invoice never changes. Billing is the Administrator's alone.
- **Printouts** are D3's (and D4's) Handlebars templates made into PDFs by `renderPdf` (from P1), written in
  `<module>.printouts.js` from the same service data as the screen, and opened with `openPdfPreview`, never a new tab.
- **The installable app's service worker** caches only static files: never `/api/`, a PDF, an export or anything from
  the vault.
- **Keep the guide and the handbook true** (once G1 and K1 are merged): a changed screen retakes its pictures
  (`npm run guide:shots -- --stale`) and corrects its chapter (`npm run guide:check`); a change to how things are
  built or run updates `docs/development/` or the runbooks.
- Copy from CIRERMS when it already solves the problem; say in your report what you copied.

## The vault and other secrets

- Only `src/shared/crypto/key-provider.js` reads the master key; only `src/shared/crypto/aes-gcm.js` encrypts and
  decrypts. Only `src/modules/vault/vault.access.js` decides who reaches a secret.
- A secret's value leaves the server only through its reveal route (`POST`, re-authentication, rate limit, audited,
  `Cache-Control: no-store`). Never in a list, an export, a printout, a guide picture, a URL, a log, an error, a
  toast, the audit trail or browser storage.
- Passwords, 2FA secrets and recovery codes follow the same care: hashed or encrypted, never logged, never returned.
- Tests and demo data use invented values only. A walkthrough that touches the vault asserts that no demo secret's
  plaintext appears in any list, export, audit row or log.

## Commands

```bash
npm ci
npm run vault:keygen
npm run migrate:fresh
npm start
```

MySQL for development: `docker run -d --name ois-db -e MYSQL_ROOT_PASSWORD=rootpw -e MYSQL_DATABASE=ois -e MYSQL_USER=ois -e MYSQL_PASSWORD=ois_password -p 3306:3306 mirror.gcr.io/library/mysql:8.0`.
Walkthroughs: `node tests/e2e/<module>-walkthrough.js` against a fresh database (see each file's header). Every
existing walkthrough must still pass, and yours must finish within 5 minutes.

## Before you push

1. Every walkthrough passes on a fresh database, and CI is green on your last push; you looked at your screens at
   1440 and 390 px, light and dark.
2. `git log --format=%B origin/master..HEAD` has no AI tool names, Co-Authored-By or session lines.
3. The diff has no white, hex or palette colour in `public/`, no change to `choices.js`, no `.env`, key file, backup
   or real credential, and touches shared files only in your module's own lines.
4. Every departure from a rule is in a `Rule change:` commit line and in the report's "Rule changes" section, and every
   feature built that the demo does not show (or shows differently) is in its "Not in the demo" section; each says
   "none" when there is none.
5. Your report note, `docs/reports/<package>.md` (outline in `docs/waves/README.md`, section 4), is the last commit.
   Then tell the owner it is there.
