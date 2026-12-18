# WP8 report

- Package: WP8 Tasks
- Branch: tasks
- Last commit: the commit that adds this report (see the branch head)
- Done by: swizfcodes
- Date: 18/12/2026

## Built (against the brief, item by item)
- **1, tables** (migration `20261210_080001_create_tasks.sql`, block `08`): `tasks` (project, number, title, description,
  type, status, priority, assignee, reporter, due date, parent task, `deleted_at` and `deleted_by`; unique project and
  number; a foreign key for every link) and `task_comments` (task, author, body, `edited_at`).
- **2, keys**: a new task locks its project's row (`SELECT ... FOR UPDATE`), writes `task_counter + 1` back and inserts the
  task in one transaction, so `FLT-42` is never given twice; a deleted task keeps its row, so its number is never reused.
- **3, the board** (`#tasks/board`, `tasks.board`): one project at a time (`?project=` picks it), filters Assignee, Type
  and Priority; columns by status in `sort_order`, grouped by category; **every task of a column, not paged**. A card shows
  the key and type icon, title, priority (Urgent flagged), due date (amber within 2 days, red when overdue, grey once
  done), subtasks done of total, comments and the assignee's avatar. Dragged to another column on a desktop; **Move**
  (on hover and from the keyboard on a desktop, on every card on a phone) opens the statuses by category with the current
  one marked "Now". On a phone the status chips show one column at a time.
- **4, the list** (`#tasks/list`, `tasks.list`): 10 a page from the server; search by key or title; filters Project,
  Assignee, Status, Priority, Type; the columns Task (key, project, title), Assignee, Status, Priority; a row opens the
  task's dialog; `?open=<id>` opens one (Ctrl K). **My Tasks** (`#tasks/mine`) is the list filtered to the person signed in
  and not done, soonest first, 10 a page, each page's cards under Overdue, Due This Week and Later.
- **5, the task's dialog**: the key in the title; status, priority and type pills; title and description; subtasks one
  level deep with Add Subtask; Comments (10 a page, `@username` mentions highlighted, an author's Edit) and the Activity
  tab (the audit trail of the task and its comments in plain words, 10 a page); at the side Project (its avatar and a link
  to its Tasks tab), Status (changeable), Assignee, Reporter, Priority, Type, Due Date, Parent. Edit and Delete as the
  record allows (`me` from the server). New Task and Edit: project (the key it will get), type, title, description,
  status, priority, assignee, due date, parent task. Every person is the shared avatar; the project is its logo.
- **6, rules in the service** (`tasks.service.js`): members, leads and administrators add and change a project's tasks
  (membership through `projectsService.roleOf`); anyone who sees a task comments; only the author edits a comment;
  administrators and leads delete (soft; the subtasks go with it); a done task is the done category.
- **7, notifications**: assigned and mentioned e-mails (D5's designs, `tasks.mail.js`) sent after the transaction commits;
  a failure is logged without the message and never undoes the change. The daily job `tasks.due` (`tasks.jobs.js`)
  e-mails each person their tasks overdue and due tomorrow, one message a person, once a day (`job_runs`).
- **8, search**: Ctrl K finds tasks by key and title (`search.repo.js` `tasks`), for those with either view privilege;
  never a deleted task.
- **9, printout**: Print on the Tasks pages is `task-report` (the page's filters; with no status chosen, the tasks not done,
  as D3 says), grouped by project, in the preview. The project sheet gains "Tasks Open" (WP3's report asked for it).
- **10, seeds**: `007_tasks.sql` grants the Developer role `tasks.board` and `tasks.list` view, add and edit;
  `demo/007_tasks.sql` puts tasks in every category on Fleet Tracker, Greenfield Results and Payroll Migration, with
  subtasks, comments (one with a mention), one task overdue and one due tomorrow.
- **11, documents**: README (*What it does*, Tasks) and CONVENTIONS (*Tasks (WP8)*). Easy to extend: `TASK_EXTRAS` in
  `tasks-common.js` takes side rows, tabs, form fields, card pills and the Work on This Task buttons (WP9's Sprint and
  Points, WP10's Time tab); the board's filters are the picker's selects in `mountTaskBoard`.
- A project's record gains its **Tasks** tab (D2's design; WP3's report asked for it): the next key, Open the Board, New
  Task and the project's tasks, 10 a page.

## Decisions taken where the brief and the design were silent
- **Two screens, as the brief says** (`tasks.board`, `tasks.list`), where the demo has one (`tasks.board`). A task is read
  with either screen's view and added or changed with either's add or edit; the list, My Tasks and the report need
  `tasks.list` view.
- **Delete and comments**: see *Rule changes*.
- **The board shows tasks, not subtasks** (as the demo's data): a card counts its subtasks. The list, My Tasks and the
  report hold subtasks too (marked "subtask of FLT-3"), so a subtask assigned to someone shows on their My Tasks. A
  subtask opens its own dialog (with its Parent); the demo opened the parent instead.
- **New Task offers the projects the person may add to** that are planned, active or on hold (the demo offered the active
  ones); the service refuses only a Legacy stub or a project with no prefix (409 `NO_TASK_PREFIX`). On Edit the project is
  fixed, so a task's key never changes.
- **E-mails**: none when a person assigns themselves; a mention e-mails only active people who may see tasks, never the
  author; an edited comment e-mails only those newly mentioned. A missing status is To Do's system row and a missing
  priority Normal (found by code), so Add Subtask needs only a title and an assignee (its type is its parent's).
- **The board's columns** are the active statuses, plus an inactive one that still holds a task, so no task disappears.
- **Not built here, as their packages own them**: the Export button on Tasks (WP12, as Projects and Domains did); the
  Work on This Task buttons, Sprint and Points (WP9), and the Time tab, Start Timer and Log Time (WP10). Each joins through
  `TASK_EXTRAS`.
- **My Tasks' filter for overdue** (the dashboard's links to `tasks/mine?filter=overdue`) is left to WP12.

## Rule changes
- `CLAUDE.md` and `CONVENTIONS.md`, *Access, audit and modules* ("Every route has `requirePrivilege(screen, action)`"),
  read with the screen's actions: **`DELETE /api/tasks/:id` is guarded by the edit privilege, not a delete action**, and
  the service lets only administrators and the project's leads delete (403 `NOT_A_LEAD` otherwise). Why: the brief says
  "administrators and leads delete", but a lead holds the Developer role, which the brief's seed grants view, add and edit
  only, so a delete privilege would have left leads unable to delete. Likewise **`POST` and `PUT /api/tasks/:id/comments`
  are guarded by the view privilege**, since the brief lets anyone who may see a task comment on it (the service lets only
  the author edit). Every route still carries a privilege check. Owner approved: no. The commit carrying a `Rule change:`
  line: the commit that adds the tasks module's routes.

## Not in the demo
- **The board's Type and Priority filters, and Unassigned in its Assignee filter**: the demo's board has an assignee filter
  only. Why: the brief (item 3) asks for the project, assignee, type and priority filters.
- **Edit on a comment, and "(edited)"**: not in the demo. Why: the brief (item 6) lets a comment's author edit it.
- **My Tasks pages at 10** with a pager under the groups (the demo shows every task), and the list's subtitle says 10 a
  page (the demo says 25). Why: 10 rows a page everywhere (owner, 10/12/2026).
- **Photos and logos**: every person (cards, the list, the dialog's assignee and reporter, comments, the Activity tab,
  subtasks) is the shared avatar with their photo when there is one; the project's logo is its avatar on the list's Task
  column and the dialog's Project row. Why: the owner's decisions of 10/12/2026.
- **Subtasks in the list, My Tasks and the task report**, each marked with its parent; a subtask opens its own dialog.
  Why: subtasks are tasks with their own keys and assignees (brief item 5); the demo only nested them under the parent.
- **The project fixed on Edit** (the demo's form lets it change). Why: a task's key is its project's prefix and number,
  and numbers are never reused (brief item 2).
- **The delete confirmation says the subtasks go with it** (the demo's names the key only). Why: a deleted task's
  subtasks would otherwise be left without their parent.

## Checks
- `tasks-walkthrough.js`: 107 passed, 0 failed, in 23 s (fresh database; run twice on the final code, both passed)
- The other walkthroughs, each on a fresh database: skeleton 104 passed in 30 s; accounts 178 in 68 s; static-tables
  111 in 10 s; printouts 80 in 18 s; projects 170 in 35 s; hosting 119 in 32 s; search-import 95 in 16 s; vault 128 in
  35 s; vault-import 138 in 21 s; none failed.
- `npm run checks` (colours, `choices.js`, files, commit messages, secrets, design): all six passed.
- Screens looked at: the board, the list, My Tasks, the task's dialog, New Task, the Move menu and a project's Tasks tab,
  at 1440 and 390 px, light and dark (the walkthrough's pictures and its layout rules on each).
- CI: the first run failed one check, "Delete removes it from the board": the walkthrough counted the board's cards
  before the board had reloaded after the dialog closed (a timing race in the test, not in Delete). The walkthrough now
  waits for the card to leave the board; it passed twice on a fresh database after the fix (107 passed, 0 failed).

## Not verified
- CI green on the branch's last push: it runs again on the push of this report.
- The checks ran on MariaDB 10.11 (which the project supports), not on MySQL 8 in Docker.
- Real phones, and real e-mail delivery (development writes the messages to `storage/mail/`).

## Files outside the package's own module
- `public/js/core/nav.js`: the Tasks module's tabs (Board, List, My Tasks) and its three pages; the phone's bottom bar
  opens the board (it opened the Soon page).
- `public/js/sections/project-record.js`: the Tasks tab (with the `tasks.list` view privilege).
- `src/modules/search/search.repo.js`, `search.service.js` and `public/js/shell/search-palette.js`: tasks in Ctrl K.
- `src/modules/projects/projects.printouts.js`: the project sheet's Tasks Open.
- `scripts/build-icons.js` and `public/assets/icons.svg`: the card's and dialog's icons (sparkles, bug, wrench, life-buoy,
  move, list-tree, message-square, kanban, send, at-sign, flag).
- `public/css/output.css`: rebuilt (`npm run css:build`).
- `README.md` and `CONVENTIONS.md`: the Tasks sections.

## For the next packages
- **WP9**: add Sprint and Points with `TASK_EXTRAS.facts`, `.formFields` (fields and the body values) and `.cardPills`; Move
  to Sprint with `.work`; the board's Sprint filter goes beside the picker's selects in `mountTaskBoard` (the board API
  takes more filters through `filtersOf` in the service). `tasks.repo.taskWhere` is where a sprint filter goes.
- **WP10**: the Time tab is `TASK_EXTRAS.tabs.push({ key: 'time', label: (task) => ..., render: (task, holder, { reload }) })`,
  and Start Timer and Log Time are `.work` buttons. A task's project and membership come with `GET /api/tasks/:id`
  (`me.canEdit`).
- **WP12**: the Export button on the Tasks pages; `filter=overdue` on My Tasks for the dashboard's tiles (add a due filter
  to `filtersOf` and `taskWhere`). My Open Tasks is `GET /api/tasks?mine=1` (its `meta.total`).
