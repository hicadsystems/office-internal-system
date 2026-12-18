# WP9 report

- Package: WP9 Sprints, the backlog and the sprint report
- Branch: sprints
- Last commit: the commit that adds this report (see the branch head)
- Done by: swizfcodes
- Date: 18/12/2026

## Built (against the brief, item by item)
- **1, tables** (migration `20261210_090001_create_sprints.sql`, block `09`): `sprints` (project, name, goal, start and end
  dates, status `planned`, `active` or `closed` as a code enum, `closed_at`), `sprint_snapshots` (one row a sprint and day:
  open and done tasks and points), `sprint_carryovers` (sprint, task, the sprint it moved to or `NULL` for the backlog),
  and on `tasks` the columns `sprint_id` and `estimate_points`; a foreign key for every link. What was added beyond the
  brief's list is under *Rule changes*.
- **2, rules in the service** (`sprints.service.js`): a sprint holds only its project's tasks (another project's task is
  refused, 422), never a subtask (422); one active sprint a project, checked under `SELECT ... FOR UPDATE` on the project's
  row with a locking read of the active sprint (409 `SPRINT_ACTIVE`, also when two Starts arrive at once); the end date on
  or after the start; administrators and the project's leads create, edit, start, complete and delete (403 `NOT_A_LEAD`);
  the project's members move its tasks between the backlog and its planned or active sprints (403 `NOT_A_MEMBER`); only a
  planned sprint is deleted and its tasks go back to the backlog; a closed sprint takes no tasks (409 `SPRINT_CLOSED`) and
  is never edited.
- **3, Start and Complete**: Start writes the day's snapshot at once and records what was committed. Complete asks where
  the unfinished tasks go (the backlog or a planned sprint of the same project), records each in `sprint_carryovers`,
  writes the final snapshot and closes the sprint, in one transaction, with an audit row for the sprint and for each task
  moved. A closed sprint's dialog and report read its snapshots and its recorded tasks, so editing, reopening or moving one
  of its tasks later changes neither (the walkthrough proves it).
- **4, the daily job** `sprints.snapshot` (`sprints.jobs.js`): each active sprint's snapshot once a day; a second run the
  same day writes nothing (its `job_runs` row, and `INSERT IGNORE` on the day's row even without that).
- **5, the backlog page** (`#sprints`, `sprints.backlog`): pick a project; the active sprint (Active, dates, days left,
  goal; tasks, points, points done; Complete), the planned sprints (Start), the Backlog (tasks in no sprint and not done,
  New Task) and the closed sprints (Print), each with its count and points; **each list 10 a page** from the server;
  assignees with the shared avatar. Tasks move with Move to Sprint (a row's menu) and by dragging a row to another section
  on a desktop, as the demo shows. New Sprint, Edit (with Delete on a planned sprint), Start ("already active" when another
  is), Complete.
- **6, the board and the task**: the board (not paged) gains a Sprint filter, set to the project's active sprint, with the
  demo's line (days left, points done of the points it holds); a card shows its points; the task's dialog shows Sprint and
  Points, its form sets them, and Work on This Task gains Move to Sprint (D5).
- **7, the sprint's dialog**: goal; Dates (days left, or the day it closed), Committed, Done, Carried Over; the burndown as
  D4 drew it (points left a working day, a snapshot a day, against the dashed ideal line); the carried-over tasks.
- **8, printout**: Print on a sprint (its dialog and the closed list) is D4's `sprint-report` (goal, dates, the numbers, the
  burndown, the done tasks, the carried-over tasks), in the preview.
- **9, seeds**: `008_sprints.sql` (Developer: `sprints.backlog` view, add, edit); `demo/008_sprints.sql`: on Fleet Tracker a
  closed sprint with a snapshot a day, its done tasks and carryovers, an active sprint halfway through, a planned sprint and
  a backlog, points on most tasks (two tasks added, FLT-10 and FLT-11). Dates count from the day the seed runs.
- **10, documents**: README (*What it does*, Sprints) and CONVENTIONS (*Sprints (WP9)*).

## Decisions taken where the brief and the design were silent
- **Committed is kept on the sprint** (`committed_tasks`, `committed_points`, written by Start), not only in the first
  snapshot: a sprint started and completed on the same day has one snapshot row (one a day), which Complete overwrites with
  the final numbers.
- **A closed sprint's done and carried-over tasks are recorded as they were** (title, status, assignee, points), so its
  report never changes after a task is renamed, re-pointed or reopened. See *Rule changes* for the table and columns.
- **A subtask takes no sprint**: it goes with its parent (the board and the backlog show tasks, not subtasks). Making a task
  a subtask takes it out of its sprint; the form sends no sprint when a Parent Task is chosen.
- **A task may leave a closed sprint** (a task done there and reopened later); the backlog therefore holds a project's tasks
  in no sprint **or left in a closed one**, not done. A closed sprint still takes no task.
- **Days left** count to the end date as the demo's code does (0 on the last day). D4's note says "counts the end date";
  the demo is the standard.
- **The burndown** uses the working days (Monday to Friday) from the start to the end (or the closing day, if later), as
  the demo; the days before the first snapshot take the committed points. The snapshot itself is written every day.
- **A sprint name is used once in a project** (422). Edit is allowed while a sprint is planned or active.
- **Start does not wait for the start date**: the lead starts a sprint when the team is ready (the demo's empty state).
- **The sprint report of an active sprint** prints its tasks now, the unfinished under "Not Done Yet" (D4 says "a closed
  (or active) sprint"; the sample is a closed one). A planned sprint has no report (409), as the demo shows no Print on it.
- **Time Logged and each task's Time** on the sprint report are left empty (N/A and -): time tracking is WP10's, which runs
  at the same time and is not on `master`.
- **The dashboard's My Sprints** is WP12's (the brief lists it to read, not to build); `GET /api/sprints/backlog` and
  `/choices` give what it needs.
- **WP8's walkthrough** drags FLT-6 on the board; the board now opens on the active sprint (brief item 6) and the demo data
  puts FLT-6 in the planned sprint, so that walkthrough sets the Sprint filter to Every Task first (one step added).

## Rule changes
- `CLAUDE.md` and `CONVENTIONS.md`, *Access, audit and modules* ("Every route has `requirePrivilege(screen, action)`"), read
  with the screen's actions: **`DELETE /api/sprints/:id` takes the delete privilege or the edit one**, and the service lets
  only administrators and the project's leads delete (403 `NOT_A_LEAD`). Why: the brief lets leads delete a sprint, but a
  lead holds the Developer role, which the brief's seed grants view, add and edit only (as WP8's task delete). Every route
  still carries a privilege check. Owner approved: no. The commit carrying a `Rule change:` line: the commit that adds the
  sprints module.
- `docs/waves/wave-4-tasks-sprints-time-billing.md`, WP9 item 1 (the tables): **added** `sprints.committed_tasks` and
  `committed_points`, the columns `title`, `status_name` and `points` on `sprint_carryovers`, and a fourth table
  `sprint_done_tasks` (sprint, task, title, assignee, points). Why: item 3 requires that a later change to a task never
  rewrites a closed sprint's report, and its done and carried-over lists name tasks; reading them from the live tasks would
  change the report. Committed: see *Decisions*. Owner approved: no. The commit carrying a `Rule change:` line: the commit
  that adds the migration.

## Not in the demo
- **10 rows a page** on each section of the backlog page and on the closed sprints, with a pager (the demo shows every
  row). Why: 10 rows a page everywhere (owner, 10/12/2026; the brief, item 5).
- **Photos and logos**: assignees on the backlog page and the task's dialog are the shared avatar with their photo. Why: the
  owner's decisions of 10/12/2026.
- **No Sprint row and no Move to Sprint for a subtask**, and Points only in a subtask's form. Why: a subtask takes no
  sprint (*Decisions*).
- **"(closed)" in the task form's Sprint list** for a task left in a closed sprint, so a save does not move it. Why: the
  form must show the value the task holds.
- **"Not Done Yet"** on an active sprint's report instead of Carried Over. Why: nothing is carried over until Complete.
- **The "already active" message has Cancel and OK** (the demo's has OK): the kit's confirmation dialog. Why: the kit.

## Checks
- `sprints-walkthrough.js`: 105 passed, 0 failed, in 20 s (fresh database; run three times on the final code)
- The other walkthroughs, each on a fresh database: skeleton 103 passed in 20 s; accounts 178 in 87 s; static-tables 111
  in 10 s; printouts 80 in 12 s; projects 170 in 27 s; hosting 119 in 23 s; search-import 95 in 12 s; vault 128 in 48 s;
  vault-import 138 in 21 s; tasks 107 in 21 s (after the one step above); none failed.
- `npm run checks` (colours, `choices.js`, files, commit messages, secrets, design): all six passed.
- Screens looked at: the backlog page, the sprint's dialog (active and closed), New and Edit Sprint, Start, Complete, Move
  to Sprint, the board with its Sprint filter, the task's dialog and form, at 1440 and 390 px, light and dark; the sprint
  report's PDF (closed and active) as images.
- The walkthrough found one real fault on the way, now fixed: two Starts at once both succeeded, because the active-sprint
  check read the transaction's first snapshot; it is now a locking read.

## Not verified
- CI green on the branch's last push: it runs on the push.
- The checks ran on MySQL 8.0 outside Docker, with Google Chrome as the walkthroughs' browser (`CHROME=`).
- Real phones, and printing on paper.
- Around midnight the walkthrough's "today" (UTC) and the company's (Africa/Lagos) differ by a day; it was run in the day.

## Files outside the package's own module
- `src/modules/tasks/tasks.repo.js` and `tasks.service.js`: a task's sprint and points (read, written, checked through
  `sprints.service.sprintForTask`, audited, and named on the Activity tab), the `sprintId` and `backlog` filters and the
  `sprint` order, as WP8's report asked.
- `public/js/sections/tasks.js`: the board's Sprint filter and its line; it imports `sprints-task-extras.js`.
- `public/js/sections/project-tasks.js`: imports `sprints-task-extras.js` (a project's Tasks tab opens tasks).
- `public/js/core/nav.js`: Backlog and Sprints under Work, and its page.
- `scripts/build-icons.js` and `public/assets/icons.svg`: `iteration-ccw`, `grip-vertical`, `play`, `inbox`.
- `public/css/output.css`: rebuilt (`npm run css:build`).
- `tests/e2e/tasks-walkthrough.js`: the Sprint filter set to Every Task before the board's drag (*Decisions*); and "the
  list shows 10 a page" now waits for the list's Loading row to go before counting. It counted that row when CI ran a beat
  slower (1 row, not 10): a race in the check, not in the list.
- `README.md` and `CONVENTIONS.md`: the Sprints sections.

## For the next packages
- **WP10** (running at the same time): the task's dialog already holds WP9's extras through `TASK_EXTRAS`; add the Time tab
  and Start Timer and Log Time the same way, and import your extras file beside `sprints-task-extras.js` in `tasks.js`,
  `project-tasks.js` and `sprints.js`. Fill the sprint report's Time Logged and each done task's Time in
  `sprints.printouts.js` (every entry on the sprint's tasks between its dates, D4's note). Both packages edit `tasks.js`,
  `nav.js`, `README.md` and `CONVENTIONS.md`: the second to merge resolves those few lines by hand.
- **WP12**: My Sprints on the dashboard reads `GET /api/sprints/backlog?projectId=` (the active sprint's days left,
  committed and done points) or a summary built on `sprints.repo`; the demo's `?filter=mine` on the backlog page is yours.
