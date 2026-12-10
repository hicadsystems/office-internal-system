# demo-freeze report

- Package: demo-freeze (the owner's decisions of 10/12/2026, written into the documents)
- Branch: demo-freeze (from design-touches 9e0ee9d)
- Last commit: this note is the last commit; the work before it ends at e364701 "Docs: the owner's decisions on photos, logos, boards, guide search and backups written into the conventions and briefs"
- Done by: swizfcodes
- Date: 10/12/2026

Documents only. The demo, the printout designs, `tokens.css` and all application code are unchanged
(`git diff --stat origin/design-touches` lists only `*.md` files).

## Built (against the brief, decision by decision)

- **1. The demo build is finished and frozen.** Recorded in `CONVENTIONS.md` (*Decisions*: "The demo is frozen"; *Changes
  from the plan*), `CLAUDE.md` (a section "Strict rules, and what to say when you change one"), `docs/waves/README.md`
  (the banner, the rules, the design-first rule) and `docs/design/README.md` (a banner at the top). D1 to D5, the design
  standard and the design touches are marked **Done** in the waves table (a new Status column, plus two rows for the
  design standard and the design touches) and in the status table at the end of `docs/PLAN.md` (with the same two rows
  and a closing note). `docs/waves/wave-0-skeleton-and-design.md` carries a banner saying the wave-0 design briefs are a
  record, not to be run again.
- **2. Strict enforcement.** `CLAUDE.md` (a short, prominent section and a new item in "Before you push"),
  `CONVENTIONS.md` (*Decisions*: "Strict rules"; *Changes from the plan*), `docs/waves/README.md` (the rules section, the
  checks, the report outline's new **Rule changes** section, and a new **section 5, "The review"**, whose items 2 to 5
  are the reviewer's matching check-list: no silent rule change, "Not in the demo" honest, the frozen files untouched,
  avatars and page size). Every wave file's header now repeats it in one sentence. (The waves README had no review step
  before; the administrator's inspection was one sentence at its top, so section 5 is new.)
- **3. Built but not in the demo.** `CLAUDE.md`, `CONVENTIONS.md` (*Decisions*: "Built but not in the demo"),
  `docs/waves/README.md` (the rules and the outline's new **Not in the demo** section) and `docs/design/README.md`.
- **4. Photos replace avatars everywhere.**
  - *Rule written*: `CONVENTIONS.md` (*Frontend*, a new *Profile photos* section, *API*: a person is `{ id, fullName,
    photoUrl }`, *Folder layout*) and `docs/design/components.md` (*Avatar*: photo when present, initials fallback, same
    size and shape, falls back when the image fails).
  - *Where it is built*: **WP1 `accounts`** (`docs/waves/wave-1-foundation.md`, build item 10). **WP1 owns user accounts**
    (Manage Users, the users table, the account menu), so the upload, replace and remove (own, and an administrator for a
    user), JPEG/PNG/WebP at most 2 MB, server-side square crop and resize with EXIF stripped, storage outside the web root
    (`storage/photos/`), serving only to signed-in users, the audit rows, `personDto` and the shared avatar component
    all live there, with its walkthrough checks and its report items.
  - *The other briefs*: one line, "use the shared avatar component (the photo when there is one)", in WP3 (members and
    leads), WP4 (deployed by), WP5 (search results), WP6 (grants, offboarding), WP8 (assignees, authors, mentions,
    activity), WP9 (backlog), WP10 (Team Time, the Time tab), WP11 (Add Time's person rows, History), WP12 (dashboard
    people), D6 (the dashboard), WP7 (through the wave header), and G2/K1/G1 (pictures, chapters, handbook). X1 checks the
    worker never caches the photo route.
  - *Choices the plan did not answer* (the owner confirms; also in the brief, "Open questions for WP1"): see **Decisions**.
- **6. A project's logo is the project's avatar everywhere** (added later the same day). Rule written in `CONVENTIONS.md`
  (*Decisions*, *Changes from the plan*, *Frontend*, API's project shape `{ id, name, logoUrl }`, a new *Project logos*
  section, the folder layout), `CLAUDE.md`, `docs/waves/README.md`, `docs/design/README.md` and `components.md` (one avatar
  component for people and projects). **Built in WP3** (it owns projects; build item 10 of `wave-2-projects-and-hosting.md`,
  checked in the brief): the optional Logo on New Project and Edit Project, replace and remove, JPEG/PNG/WebP at most
  2 MB, **no SVG**, square crop and resize with metadata stripped through WP1's shared `src/shared/image.js`, `storage/logos/`
  outside the web root, `GET /api/projects/:id/logo` for signed-in users (`projects.list` view), `PUT`/`DELETE` by the
  edit rule, audited (`LOGO_SET`, `LOGO_REMOVE`), `projectDto`. Every later brief that shows projects (wave 2 header, WP4,
  WP5, WP6, wave 4 header, WP12, D6, wave 6) says to use the shared component. Printouts do not carry the logo (open question).
- **5. Pagination is 10 a page everywhere.** `CONVENTIONS.md` (*Decisions*: "Page size", *Changes from the plan*, *API*,
  *Frontend*), `CLAUDE.md`, `docs/waves/README.md`, `docs/design/components.md` (*List view*, the page table), and the
  briefs that build a list: WP1 (Users, Roles, Audit Trail), WP2 (each Static Table; Print List is not paged), P1 (the
  printout is not paged), WP3 (projects, clients, works done, members), WP4 (servers, domains, environments,
  deployments), WP5 (imports' problem rows and results), WP6 (secrets, grants, offboarding), WP7 (import problem rows,
  drill history), WP8 (tasks), WP9 (the backlog's sections), WP10 (Team Time), WP11 (invoices, payments, rates, Add
  Time), WP12 (dashboard lists). **Exports are not paged**: `CONVENTIONS.md` (*API*), WP12's export item and its
  walkthrough.

## Page sizes found today (nothing changed in code or the demo)

| Where | Today | Goes to the brief of |
|---|---|---|
| `src/modules/tables/tables.service.js:13` `PAGE_SIZE = 25` (the Static Tables; its route comment `tables.routes.js:8`) | 25 | WP2 ("change the page size to 10 (owner, 10/12/2026)") |
| `src/modules/users/users.service.js:9` `PAGE_SIZE = 25` (`pageSize` query allowed up to 100) | 25 | WP1 |
| `src/modules/audit/audit.service.js:7` `PAGE_SIZE = 25` (same limit) | 25 | WP1 |
| `src/modules/access/access.service.js:8` `PAGE_SIZE = 25` (`access.routes.js:21` comment) | 25 | WP1 |
| `public/js/ui/pager.js:15` `PAGE_SIZE = 25`, read by `public/js/ui/list-view.js` (comments at both file heads) | 25 | WP1 (the first package that builds lists on it; WP2 relies on it) |
| The screens' header comments: `admin-users.js`, `admin-roles.js`, `admin-audit.js`, `static-table.js` | "25 a page" | WP1 and WP2, with their screens |
| **The demo**: `docs/design/demo/01-kit.js:161,179` (the pager shows "Page n of ⌈rows ÷ 25⌉" and disables Next at 25 rows); "25 a page" in `60-tasks.js:2,76`, `27-exports.js:29` ("not only the 25 on screen"); `docs/design/README.md` (lines about Tasks, Team Time and the exports) and `docs/design/demo/*` | 25 | **No one: frozen, stays as drawn.** `docs/design/README.md` says so |
| `docs/waves/wave-0-skeleton-and-design.md` (D2's "25 a page"), kept as the record | 25 | no one |
| The guide's search (G1: "2 characters, 25 results") | a cap of 25, not a page | the owner (see below) |
| `src/modules/auth/auth.throttle.js:11` `MAX_FAILURES = 25` | not a page size | unrelated |

No other list size exists in the skeleton: every list takes `page`/`pageSize` from the same four services, and the client
reads the size from the API's `meta` (falling back to `pager.js`'s constant).

## Decisions taken where the brief and the design were silent

- **Where the photo is built:** WP1 (it owns Manage Users, the users table and the shell's account button). Its size and
  the open questions are in the brief.
- **The review step:** the waves README had none, so I added section 5 as the reviewer's check-list instead of changing a
  step that did not exist.
- **Status column:** the waves table had none; I added one (and two rows for the design standard and the design touches)
  to be able to mark D1 to D5 done. S0 is marked Done too, on the owner's session's facts from master's history: S0 and D1 to D4 were built on `wave-zero`
  (not `skeleton`) and merged as PR #2 on 07/12/2026.
- **"Merged on"** is filled from the owner's session: PR #2 (07/12/2026) for S0 and D1 to D4; PR #3 (design standard), #4 and
  #5 (design-gaps), #6 (design touches), all 10/12/2026; demo-freeze is not merged, so it has no row.
- **The photo route needs no screen privilege.** The owner said photos are "served only to signed-in users", so reading
  a photo (and changing your own) cannot need a screen privilege a Developer lacks. I wrote it as a `public: true`
  (self-guarded) `profile` module, like `auth`, and told WP1 to declare it as a rule change. I did not widen anything else.
- **Image library:** `sharp` is a native module, which the rules exclude. The brief tells WP1 to use a pure JavaScript or
  WebAssembly library and, if none decodes WebP, to say so or ask the owner, never to add a native module silently.
- **Server crop only, no crop tool, no upload rate limit:** the owner did not ask for them, so WP1 does not invent them.
- **Boards are not paged lists:** the task board's columns stay as the demo shows; the wave 4 header tells WP8 to say if a
  column needs paging.
- **The guide's search cap of 25** is not a page. I left it and named it for the owner.
- **Page-size constant:** the brief says "the one page-size constant" for the browser (`pager.js`); on the server each
  module still has its own constant until the packages named above change them (I did not create a shared server file:
  WP1 and WP2 run at the same time and would collide on it).

- **Project logos:** reading a logo needs the `projects.list` view privilege, so no rule is bent there (the owner's
  decisions on SVG, who may change one, the format and the printouts are in the table below).

## Checks

- `npm ci`: ran clean. `npm run design:check`: passed (68 tokens imported, none defined, the mark matches).
- `git diff --stat origin/design-touches`: only `.md` files; nothing in `src/`, `public/`, `tests/`, `scripts/`,
  `docs/design/demo*`, `docs/design/printouts/`, `docs/design/tokens.css` or `choices.js`.
- Every `docs/`, `src/`, `public/`, `scripts/` or `tests/` path I added resolves, except the ones that name files future
  packages will create (`src/modules/profile/`, `src/shared/person.js`, `storage/photos/`, the other reports and
  walkthroughs), which the existing documents already do in the same way.
- `git log --format=%B origin/design-touches..HEAD`: no AI tool name, no Co-Authored-By and no session line (the file
  name `CLAUDE.md` is the one allowed exception). Commits are by swizfcodes.

## Rule changes

**Rule changes: none.** This package only writes the owner's decisions into the documents. One departure from my tooling's
defaults is worth saying: the tooling asked for attribution lines on commits; `CLAUDE.md` rule 3 forbids them, so none were
added.

## Not in the demo

**Not in the demo: none built** (documents only). The decisions that the demo does not show are recorded for the
packages that build them: profile photos (WP1), project logos (WP3) and 10 rows a page (WP1, WP2 and every list), with the demo left as drawn
(`docs/design/README.md`, *Owner decisions after the freeze*).

## Not verified

- CI (nothing opens a pull request; the branch is pushed).
- No walkthrough was run: nothing outside the documents changed.

## Files outside the package's own module

- This package is documents only. It edits `CLAUDE.md`, `CONVENTIONS.md`, `docs/PLAN.md`, `docs/waves/*.md`,
  `docs/design/README.md` and `docs/design/components.md` (these two are descriptions, not the demo), and adds this note.

## For the next packages

- Say "Rule changes" and "Not in the demo" in every report, with a `Rule changes: none` / `Not in the demo: none` line when
  there are none; put a `Rule change:` line on the commit that changes a rule.
- WP1: build the photos and the avatar component first; every later package depends on `personDto` and `avatar`.
- WP1 and WP2: change the page size to 10 (owner, 10/12/2026) in the places in the table above.

## Owner decisions of 10/12/2026 on the earlier open questions ("apply your suggestions")

Each is written into `CONVENTIONS.md` (*Decisions*, and the matching section) and into the brief that builds it.

| Decision | Where |
|---|---|
| **Photos:** `jimp` (pure JavaScript with a WebAssembly WebP codec, no native module; proven on the host before use); stored as a 256 px JPEG in `storage/photos/`; the public, self-guarded `profile` module, **stated as a Rule change** in WP1's commit and report | `CONVENTIONS.md` (*Libraries*, *Profile photos*); `wave-1-foundation.md` WP1, "Owner decisions for WP1" |
| **Guide search:** at most 10 results | `CONVENTIONS.md` (page-size row); `wave-6-guide-and-handbook.md` G1 |
| **Task board columns are not paged** (each column shows all its tasks): the one stated exception to 10 a page; task lists and the backlog stay at 10 | `CONVENTIONS.md` (*Decisions*, *Changes from the plan*, *Frontend*), `CLAUDE.md`, `docs/waves/README.md`, `docs/design/README.md`; `wave-4-...md` header, WP8 item 3, WP9 item 6 |
| **Project logos:** no SVG; only the lead and administrators change one (`projects.list` edit plus the service rule, a member gets 403); stored as a 256 px PNG or WebP keeping transparency; no logo on the printouts for now (frozen; added later only as a stated change the owner asks for) | `CONVENTIONS.md` (*Decisions*, *Project logos*); `wave-2-projects-and-hosting.md` WP3, "Owner decisions for WP3" and item 10; `docs/design/README.md` |
| **Backups:** `storage/photos/` and `storage/logos/` are in the backups and restored with the database; the vault key and `.env` stay out | `CONVENTIONS.md` (*Hosting*, *Profile photos*, *Project logos*); `wave-1-foundation.md` WP2 (build and check); `wave-3-vault.md` WP7 (the restore drill checks that a restored photo and logo display) |

The report's own "Decisions" above that proposed these (the open image library, grey flattening for logos, member editing,
the guide cap, boards) are now settled by the owner.

## Open questions

**Open questions: none.**
