# Office Internal System: the waves, for any developer

> **The demo build is finished and frozen (owner, 10/12/2026).** The design phase is closed: D1 to D5, the design
> standard and the design touches are done. `docs/design/demo.html`, the printout designs and `docs/design/tokens.css`
> are the approved standard, and **nobody changes them unless the owner asks**; any change is stated (a `Rule change:`
> commit line and a "Rule changes" section in the report, section 4). The build packages come next.

This folder hands out the work of the plan (`docs/PLAN.md`, Revision 2), the CIRERMS way. Any developer can take a
package: a person, or an AI coding session working for one. Each wave has its own file with a full brief per
package: what to build, what to read first, the model and effort to use if you work with an AI session, the checks,
and the report note to leave. Read this page first, then your wave's file, then everything its brief lists under
"Read first". `CONVENTIONS.md` is binding throughout; where it and the plan differ, it wins.

The administrator (who keeps `docs/PLAN.md`) inspects every branch before telling the owner it is ready to merge.
The owner merges on GitHub. Nobody else merges, and nobody opens pull requests.

## 1. The waves

A package may start only when everything in its "Needs merged first" column is on `master`. Two packages in the same
wave that do not depend on each other can run at the same time, by two developers. Tell the owner which package you
take before you start, so two people never take the same one.

| Wave | File | Package | Branch | Needs merged first | Model · effort (AI session) | Size | Migration block | Seed file | Status |
|---|---|---|---|---|---|---|---|---|---|
| 0 | `wave-0-skeleton-and-design.md` | S0 Deployed skeleton from the CIRERMS core | `skeleton` | nothing | Opus 5.5 · high | L | `00` | `001_access.sql` | Done |
| 0 | `wave-0-skeleton-and-design.md` | D1 Design: the look, the shell, accounts, Static Tables, projects and hosting pages | `design-foundation` | nothing | Sonnet 5.5 · medium | L | none | none | Done |
| 0 | `wave-0-skeleton-and-design.md` | D2 Design: the vault and tasks pages | `design-vault-tasks` | D1 | Sonnet 5.5 · medium | M | none | none | Done |
| 0 | `wave-0-skeleton-and-design.md` | D3 Design: the printouts (HTML templates, design only) | `design-printouts` | D1 | Sonnet 5.5 · medium | M | none | none | Done |
| 0 | `wave-0-skeleton-and-design.md` | D4 Design: the sprints, time and billing pages and their printouts | `design-sprints-time-billing` | D2, D3 | Sonnet 5.5 · medium | L | none | none | Done |
| 0 | `wave-0-skeleton-and-design.md` | D5 Design: the demo's missing pages and flows (imports, vault operations, dashboard, exports, e-mails, the two journeys) | `design-gaps` | nothing (D1 to D4 are merged) | Sonnet 5.5 · medium | L | none | none | Done |
| 0 | `docs/reports/design-standard.md` | Design standard: the demo is the standard for the live code (tokens, the kit's list, the look) | `design-standard` | nothing | Sonnet 5.5 · medium | M | none | none | Done |
| 0 | `docs/reports/design-touches.md` | Design touches: the account menu, the side menu's scroll place, the teal printouts | `design-touches` | design-standard | Sonnet 5.5 · medium | S | none | none | Done |
| 1 | `wave-1-foundation.md` | WP1 Accounts and security: 2FA, lockout, Forgot Password, users, roles, audit trail | `accounts` | S0, D1 | Opus 5.5 · high | L | `01` | `002_accounts.sql` | Not started |
| 1 | `wave-1-foundation.md` | WP2 Static Tables, settings and backups | `static-tables` | S0, D1 | Sonnet 5.5 · medium | M | `02` | `003_lookups.sql` | Not started |
| 1 | `wave-1-foundation.md` | C1 CI on every push, and the owner's deploy | `ci` | S0 | Sonnet 5.5 · medium | M | none | none | Not started |
| 1 | `wave-1-foundation.md` | P1 Printouts: the Chromium renderer, the preview, Static Tables' Print List | `printouts` | WP1, D3 | Sonnet 5.5 · medium | M | none | none | Not started |
| 2 | `wave-2-projects-and-hosting.md` | WP3 Clients and projects | `projects` | WP1, WP2, P1 | Sonnet 5.5 · high | L | `03` | `004_projects.sql` | Not started |
| 2 | `wave-2-projects-and-hosting.md` | WP4 Servers, environments, deployments, domains | `hosting` | WP3 | Sonnet 5.5 · high | M | `04` | `005_hosting.sql` | Not started |
| 2 | `wave-2-projects-and-hosting.md` | WP5 Search and imports | `search-import` | WP4 | Sonnet 5.5 · medium | M | `05` (if any) | none | Not started |
| 3 | `wave-3-vault.md` | WP6 The vault | `vault` | WP4, D2 | Opus 5.5 · high | L | `06` | `006_vault.sql` | Not started |
| 3 | `wave-3-vault.md` | WP7 Vault operations: password import, restore drill, key custody, VPS runbook | `vault-ops` | WP6 | Sonnet 5.5 · high | M | `07` (if any) | none | Not started |
| 4 | `wave-4-tasks-sprints-time-billing.md` | WP8 Tasks | `tasks` | WP5, D2 | Sonnet 5.5 · high | L | `08` | `007_tasks.sql` | Not started |
| 4 | `wave-4-tasks-sprints-time-billing.md` | WP9 Sprints, the backlog and the sprint report | `sprints` | WP8, D4 | Sonnet 5.5 · high | M | `09` | `008_sprints.sql` | Not started |
| 4 | `wave-4-tasks-sprints-time-billing.md` | WP10 Time tracking: My Time, the timer, Team Time, timesheets | `time-tracking` | WP8, D4 | Sonnet 5.5 · high | M | `10` | `009_time.sql` | Not started |
| 4 | `wave-4-tasks-sprints-time-billing.md` | WP11 Billing: rates, invoices, payments | `billing` | WP10 | Opus 5.5 · high | L | `11` | `010_billing.sql` | Not started |
| 5 | `wave-5-polish.md` | WP12 Dashboard and exports | `dashboard-exports` | WP7, WP9, WP11 | Sonnet 5.5 · medium | M | `12` (if any) | `011_dashboard.sql` (if any) | Not started |
| 5 | `wave-5-polish.md` | X1 The installable app | `installable-app` | WP7, WP9, WP11 | Sonnet 5.5 · medium | S | none | none | Not started |
| 6 | `wave-6-guide-and-handbook.md` | G1 The user guide's machinery, its picture script, the PDF book, Getting Started | `user-guide` | WP12, X1 | Sonnet 5.5 · high | M | none | none | Not started |
| 6 | `wave-6-guide-and-handbook.md` | G2 Every module's chapter and its pictures | `user-guide-content` | G1 | Sonnet 5.5 · medium | L | none | none | Not started |
| 6 | `wave-6-guide-and-handbook.md` | K1 The developer documents and the technical handbook (one Word file, one PDF) | `docs-book` | WP12, X1 | Sonnet 5.5 · medium | M | none | none | Not started |
| 6 | `wave-6-guide-and-handbook.md` | D6 Dashboard redesign (the project's last package: the dashboard's calmer design, revisited once everything else is done) | `dashboard-redesign` | every other package, G1, G2 and K1 included | Sonnet 5.5 · medium | M | none | none | Not started |

The waves are an order, not a wall: WP1, WP2 and C1 can run at the same time; D2 and D3 run alongside wave 1, and D4
alongside waves 1 to 3; WP5 and WP6 both need only WP4 (WP6 also D2), so they can run at the same time; WP9 and WP10
run together after WP8, and WP11 follows WP10; WP12 and X1 run together, and so do G1 and K1. The vault comes before
tasks on purpose (plan, section 9): passwords kept in spreadsheets and chat are the bigger risk. Tasks, sprints, time
tracking and billing are built in-house (owner, 03/12/2026); the owner may hold WP8 until WP6 is merged. D6 is the last
package of the project, after every other one (owner, 10/12/2026): the dashboard is built as the demo shows it until then.

**Status** is kept by the administrator (`docs/PLAN.md`, *Package status*, which has the merge dates). S0 and D1 to D5,
the design standard and the design touches are done and merged (S0 and D1 to D4 on the `wave-zero` branch, 07/12/2026)
and the design is frozen.

A seed file named in the table is for every environment (roles, grants, lookups, settings). Demo data for the same
package goes in `src/db/seeds/demo/` under the same number, and never runs in production.

**Model · effort** applies only if you work with an AI coding session: use that model and effort, give the session
this README and your wave's file as its brief, and make sure it follows the rules below and `CLAUDE.md`. Opus 5.5 is
kept for the packages the rest build on, that guard the credentials or that handle money (S0, WP1, WP6, WP11); Sonnet
5.5 does the rest.

## 2. Rules for everyone (binding)

The owner's rules, never to be broken:
1. **Your branch only.** Create the package's branch from the latest `master` and publish it at once
   (`git push -u origin <branch>`). Work only there. Never push to `master` or to another package's branch.
2. **No pull requests of any kind.** The owner opens and merges them.
3. **Nothing about the tools you used.** No mention of AI assistants, their makers or their models in commit
   messages, code, comments or documents (`CLAUDE.md` and the model column of these wave files excepted), and no
   Co-Authored-By or session-link lines in commits.
4. **Commit author.** Everyone commits as the owner, people and AI sessions alike:
   `git config user.name swizfcodes` and `git config user.email 191121624+swizfcodes@users.noreply.github.com`
   (repository-local, set before the first commit; changed by the owner from ghosted34 to swizfcodes on 10/12/2026).
5. **Never edit `public/js/core/choices.js`** (the owner's own component). Use it as it is.
6. Treat the owner's e-mail address and any personal data as private. **Never put a real credential anywhere but the
   vault**: not in code, seeds, tests, fixtures, printouts, guide pictures, reports, chat or commits. `.env` and key
   files are never committed.

**Strict rules (owner, 10/12/2026).** Every rule on this page, in `CLAUDE.md`, in `CONVENTIONS.md` and in your brief
is binding. A package that **changes a rule, bends one or departs from one must say so**: in the commit that does it,
a line starting `Rule change:` (the rule, and what was done instead), and in its report a section **"Rule changes"**
(the rule, what was done instead, why, and whether the owner approved it). A report with none says "Rule changes:
none". **No silent deviation**: work that departs from a rule without saying so is not accepted for merge.

**Built but not in the demo (owner, 10/12/2026).** The demo is the standard, but some agreed features are not in it
(the two decisions below, for example). When your package builds something the demo does not show, or builds it
differently, your report has a section **"Not in the demo"**: each item, and why it was done anyway (the decision,
rule or brief it comes from). A report with none says "Not in the demo: none".

**Three owner decisions every package follows (10/12/2026):**
- **Photos replace avatars everywhere.** A user may upload a real photo (built in WP1, which owns accounts); once they
  have one it replaces their initials wherever a person is shown. Every package that shows a person uses the shared
  avatar component (`public/js/ui/avatar.js`), which shows the photo when there is one and the initials otherwise.
- **A project's logo is its avatar everywhere.** A project may have an uploaded logo (built in WP3, which owns projects;
  only the lead and administrators change it);
  once it has one, the same shared avatar component draws it wherever a project is shown, and the current project avatar
  otherwise. Every package that shows a project uses the component.
- **10 rows a page everywhere.** Every paged list is 10 a page by default, on the server and in the browser. Exports
  are not paged: they hold the whole filtered list. The one stated exception is a task board's columns (a board is seen
  whole). The S0 skeleton's code and the demo still use 25: the next package
  that touches each place changes the code to 10 (the demo stays as drawn); each brief that does so says it.

The project's rules (`CONVENTIONS.md` holds them in full):
- **Design first.** The design demo (`docs/design/demo.html`, built from `docs/design/demo-src.html`;
  `docs/design/README.md` explains every page) is **the design standard** (owner, 09/12/2026) and **is frozen** (owner,
  10/12/2026): a build package makes the app match it, and where the app and the demo differ the app is wrong (the two
  owner decisions above are the exceptions, and are reported under "Not in the demo"). Printouts follow D3's templates
  (`docs/design/printouts/`). The colours are `docs/design/tokens.css` alone (`input.css` imports it; `npm run
  design:check`). A change to the look or a page goes into `docs/design/` first and is approved by the owner, and only
  then is it built; with the design phase closed, that happens only when the owner asks. Anything the design lacks is
  raised in your report, not invented. Only a design package the owner commissions changes `docs/design/`. Text never stretches vertically (no broken words, no column so narrow its text runs down the
  screen): `npm run layout:check` for the demo, and every walkthrough checks the real screens with `t.layoutIssues(page)`.
- **No stored procedures, functions, triggers or views.** Logic in the module's `*.service.js`, plain parameterised
  SQL in its `*.repo.js`.
- **Migrations** only in your package's block: `src/db/migrations/20261210_WW####_name.sql`. Never edit a merged
  migration. Your seed file is the one in the table; your demo data goes in `src/db/seeds/demo/`.
- **Modules** register from `src/modules/<m>/<m>.module.js`. Every route is guarded with
  `requirePrivilege(screen, action)` (the server refuses to start with an unguarded route). Every write runs in
  `db.transaction` with `audit.record(tx, actor, {...})`. Pages go in `public/js/core/nav.js` with screen, action and
  view, and every button checks `can(screen, action)`. Grants for the Developer role go in your seed file.
- **Record rules live in the service**: who may edit a project, manage its members or reach a secret is decided
  there, never only by hiding a button.
- **Touch only your module's files.** Shared files (`nav.js`, `README.md`, `CONVENTIONS.md`, the seeds, the printout
  partials and CSS) change only in your module's own lines or section. A change a shared component needs is named in
  your report, not slipped in.
- **Look**: colour tokens only (no `bg-white`, `text-white`, hex or Tailwind palette colours), light and dark mode,
  desktop and phone, the fluid type scale, Lucide icons from the sprite, dates `dd/mm/yyyy`, no inline scripts or
  `on*=` handlers, `textContent` not `innerHTML`. Every add and edit in a dialog (a sheet on a phone). Wide tables
  never scroll sideways; **10 rows a page** from the server. Rebuild the CSS (`npm run css:build`) when you add classes.
- **Printouts** are D3's Handlebars templates made into PDFs by Chromium (`renderPdf`, P1) and open in the app's
  preview (`openPdfPreview`), never a new tab. **Never a secret in a printout.**
- **Secrets**: never in a list, a URL, a log, an error, the audit trail, a printout, an export or browser storage
  (`CONVENTIONS.md`, *The vault*).
- **Once G1 and K1 are merged**, a package that changes a screen retakes its guide pictures and corrects its chapter,
  and one that changes how things are built or run updates `docs/development/` or the runbooks.
- **Placeholder numbers** (lockout, reveal limits, reminder days, the time edit window, the currency, VAT and
  payment terms) are settings in the database, so the owner's real values can be entered later without a code
  change.
- **Money is never a float** (`CONVENTIONS.md`, *Sprints, time and billing*), and an issued invoice never changes.

## 3. Checks before you report

1. MySQL in Docker: `docker run -d --name ois-db -e MYSQL_ROOT_PASSWORD=rootpw -e MYSQL_DATABASE=ois -e MYSQL_USER=ois -e MYSQL_PASSWORD=ois_password -p 3306:3306 mirror.gcr.io/library/mysql:8.0`
   (the mirror avoids Docker Hub's rate limit). `.env` from `.env.example` with those credentials and a development
   vault key (`npm run vault:keygen`).
2. `npm ci`, `npm run migrate:fresh`, `npm run seed`, `npm start`.
3. **Walkthroughs** (Playwright; `tests/e2e/`): every existing walkthrough must still pass on a fresh database
   (`migrate:fresh` and `seed` before each), and a build package adds its own, `tests/e2e/<module>-walkthrough.js`, in
   the same style. **Each walkthrough runs in 5 minutes at most** (it prints its time and fails over 5 minutes): the
   rules, privileges (a 403 for someone without the grant) and audit rows through the API; every action through the
   screens once at desktop light; desktop dark, phone light and phone dark only each page and its main dialog; each
   printout opens in the preview with pages. No browser errors anywhere. Demo accounts sign in with the demo 2FA
   secrets from `src/db/seeds/demo/`.
4. **CI is green** on your branch's last push (from C1 on).
5. Look at your screens yourself at 1440 and 390 px wide, light and dark: nothing cut off, nothing scrolling sideways,
   no word broken across lines. `npm run design:check` passes (and `npm run layout:check` after a design change).
6. Before pushing: `git log --format=%B origin/master..HEAD` has no AI tool names and no Co-Authored-By lines; the diff
   has no white, hex or palette colours in `public/`, no change to `choices.js`, no `.env`, no key file and no real
   credential.
7. Every departure from a rule is in a `Rule change:` commit line and in the report's "Rule changes" section; every
   feature the demo does not show (or shows differently) is in "Not in the demo". Both say "none" when none.

## 4. The report note (required)

When you have finished, write your report as a file on your branch, commit it last, and push:
`docs/reports/<package>.md` (for example `docs/reports/WP3.md`). It **must** start with the package, the **branch**
and the **last commit**, so the administrator can inspect the branch. Then tell the owner it is there. Do not wait
for a reply; the administrator's findings come back through the owner, to the same branch, and a new report note
replaces the old one.

Copy this outline:

```markdown
# <package> report

- Package: <for example WP3 Clients and projects>
- Branch: <for example projects>
- Last commit: <short hash and message>
- Done by: <your name, or the name of the person it was done for>
- Date: <dd/mm/yyyy>

## Built (against the brief, page by page)
- <page or part>: <what it does now>

## Decisions taken where the brief and the design were silent
- <the question>: <what you chose, and why>

## Rule changes
- <the rule (file and wording)>: <what was done instead>. Why: <the reason>. Owner approved: <yes, with the date and
  where, or no>. The commit carrying a `Rule change:` line: <short hash>
- Or, if there are none: **Rule changes: none**

## Not in the demo
- <the feature or screen>: <not in the demo, or built differently from it, and how>. Why it was done anyway: <the
  decision, rule or brief it comes from>
- Or, if there are none: **Not in the demo: none**

## Checks
- <walkthrough>: <passed> passed, <failed> failed, in <seconds> s (fresh database)
- CI: <green or red> on <short hash>
- Screens looked at: <which, at which widths and themes>

## Not verified
- <anything you could not check, and why>

## Files outside the package's own module
- <shared file>: <what changed and why>

## For the next packages
- <what they must know>
```

## 5. The review (the administrator's check-list)

The administrator inspects every branch before telling the owner it is ready to merge (top of this page). The checks
below are in addition to section 3 and the brief's own checks; a branch that fails one is sent back through the owner.

1. The report follows the outline in section 4 and its first lines name the package, branch and last commit.
2. **No silent rule changes.** Read the diff and the commits against `CLAUDE.md`, `CONVENTIONS.md`, this page and the
   brief. Every departure from a rule (a route without `requirePrivilege`, a native module, a float for money, a
   literal page size, a timer in the process, a hand-drawn avatar, a colour outside the tokens, and so on) must be in a
   commit line starting `Rule change:` **and** in the report's "Rule changes" section with its reason and whether the
   owner approved it. A departure that is in neither is a failure, whatever its merit. A report with no such section,
   or one that does not say "Rule changes: none", is sent back.
3. **"Not in the demo" is honest.** Compare the screens with `docs/design/demo.html`; every page, field, button or
   behaviour the demo does not show, or shows differently, is listed in "Not in the demo" with the decision, rule or
   brief it comes from. Something the demo lacks that the brief does not call for is not built (never invented).
4. **The demo, the printout designs and `tokens.css` are untouched** (`git diff --stat origin/master` shows nothing in
   `docs/design/demo*`, `docs/design/printouts/` or `docs/design/tokens.css`), unless the owner asked and the report
   says so under "Rule changes".
5. **Photos, logos and pages.** Every place the package shows a person or a project uses the shared avatar component (the
   photo or logo when there is one); every paged list is 10 rows a page from the shared constant, and exports are not paged.
