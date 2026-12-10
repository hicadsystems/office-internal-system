# Wave 4: tasks, sprints, time and billing

Four packages. **Tasks are built in-house** (owner, 03/12/2026), not adopted from Jira, Linear or Plane, and so are
**sprints, time tracking and billing**, which the owner brought into scope the same day (the plan's "a task board is
enough" no longer holds). WP8 comes first; WP9 and WP10 then run at the same time, by two developers; WP11 follows
WP10. The vault comes first (plan, section 9): the owner may hold WP8 until WP6 is merged.

Read `docs/waves/README.md` first: its rules, checks and report note are binding. The demo is frozen and the rules are
strict (owner, 10/12/2026): a rule change or a feature the demo does not show goes in the commit (`Rule change:`) and in
the report's "Rule changes" and "Not in the demo" sections.

Common to all four:
- **Lists are 10 rows a page** (owner, 10/12/2026), from the shared constant; the demo draws 25 and stays as drawn.
  Exports are not paged. **The one stated exception: the task board's columns are not paged** (owner, 10/12/2026): a board is seen
  whole, so each column shows all its tasks. The task lists, the backlog and every other list stay paged at 10.
- **Every person shown is drawn with the shared avatar component** (WP1): the photo when there is one, the initials
  otherwise; responses carry a person as `personDto` (`{ id, fullName, photoUrl }`). **A project's logo is its avatar
  everywhere** (owner, 10/12/2026): task cards and the board, sprints, the backlog, time entries, Team Time, invoices and
  their lines on screen use the same component with the project's logo when there is one (`projectDto`, WP3).

---

## WP8 `tasks`: tasks

- **Branch:** `tasks` · **Needs merged first:** WP5, D2
- **AI session:** Sonnet 5.5, effort high · **Size:** L · **Migration block:** `08` · **Seed:** `007_tasks.sql`

### Read first
- `docs/PLAN.md`: section 4 (the Tasks and Task comments rows).
- `CONVENTIONS.md`: *Database* (task keys, soft delete), *Access, audit and modules*.
- D2's demo (board, list, My Tasks, the task's dialog) and `docs/reports/D2.md`; D3's `task-report` template;
  `docs/reports/WP3.md` (membership and the task prefix) and `docs/reports/WP5.md` (search).
- D5's demo (`docs/design/README.md`, *The gaps closed (D5)*): the task's **Work on This Task** buttons (Move to Sprint,
  Start Timer, Log Time), the assignment, mention and due-tasks e-mails (`#emails`) and the Export button on Tasks.

### Build (as the demo shows)
1. **Tables**: `tasks` (project, number, title, description, type, status, priority, assignee, reporter, due date,
   parent task, `deleted_at`; a unique project and number) and `task_comments` (task, author, body, edited at).
2. **Keys**: a new task takes the project's next number inside its transaction (`SELECT ... FOR UPDATE` on the
   project), shown as `ACME-42`. Numbers are never reused, not even after a delete.
3. **Board** (`tasks.board`): columns by status in `sort_order`, grouped by category, **each column showing all its
   tasks, not paged** (owner, 10/12/2026: a board is seen whole); a card shows key, title,
   assignee, priority and due date; on desktop a card can be dragged to another column, and on a phone (and from the
   keyboard) it moves through a Move menu. Filters: project, assignee, type, priority.
4. **List** (`tasks.list`): **10 a page** from the server, the same filters plus status, the key columns only, a row
   opening the task's dialog. **My Tasks** is the list filtered to the signed-in person.
5. **The task's dialog**: every field; subtasks one level deep (a subtask cannot have its own); comments with
   `@username` mentions; the Activity tab (the audit trail for the task and its comments). **Assignees on cards and in
   the list, reporters, comment authors, mentions and the Activity tab's people** use the shared avatar component.
6. **Rules in the service**: members of the project add tasks and edit them; anyone may comment on a task they can
   see; only the author edits their comment; administrators and leads delete (soft). A done task is the done category,
   never a status name.
7. **Notifications**: an e-mail when a person is assigned a task or mentioned, sent after the transaction commits
   (a failure to send never undoes the change; it is logged without the body); a daily job (`tasks.due`) e-mails
   each person their tasks due tomorrow and overdue, once a day.
8. **Search**: tasks join Ctrl K by key and title (WP5's search route), for those who may see them.
9. **Printout**: Print on the list (`task-report`, the list's filters, grouped by project), in the preview.
10. Seeds: `007_tasks.sql` (grants to Developer: both screens, view, add, edit); `demo/007_tasks.sql`: tasks on the
    demo projects in every category, subtasks, comments with a mention, one overdue.
11. `README.md` and `CONVENTIONS.md`: what was built. Leave the board's filters and the task's dialog easy to extend:
    WP9 adds a Sprint filter and two fields, WP10 a Time tab.

### Check
`tests/e2e/tasks-walkthrough.js` (within 5 minutes): keys under concurrent creation (two tasks created at once get
different numbers), the membership rules through the API, subtasks one level deep, mentions and assignment e-mails
(written to `storage/mail/` in development), the due-date job run twice on the same day sending once, the Move menu on
a phone, the task report opening with pages, audit rows. Every existing walkthrough still passes. Look at every page
at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP8.md`, then tell the owner.

---

## WP9 `sprints`: sprints, the backlog and the sprint report

- **Branch:** `sprints` · **Needs merged first:** WP8, D4
- **AI session:** Sonnet 5.5, effort high · **Size:** M · **Migration block:** `09` · **Seed:** `008_sprints.sql`

### Read first
- `CONVENTIONS.md`: *Sprints, time and billing*, *Database*, *Access, audit and modules*.
- D4's demo (the backlog, the sprint's dialog, Start and Complete, the board's Sprint filter, the burndown) and
  `docs/reports/D4.md`; D4's `sprint-report` template; `docs/reports/WP8.md` (the board, task numbers, the done
  category).
- D5's demo: Move to Sprint from the task's dialog, and the dashboard's **My Sprints** (days left, points done against
  committed; `docs/design/README.md`, *The gaps closed (D5)*).

### Build (as the demo shows)
1. **Tables**: `sprints` (project, name, goal, start date, end date, status: planned, active or closed, a code enum;
   closed at); `sprint_snapshots` (sprint, date, open and done tasks, open and done points; one row a sprint and
   day); `sprint_carryovers` (sprint, task, and the sprint it moved to, or none for the backlog). Two new columns on
   `tasks`: `sprint_id` and `estimate_points` (optional, a whole number from 0 to 100).
2. **Rules in the service**: a sprint belongs to one project and holds only that project's tasks; a project has at
   most one active sprint (checked under `SELECT ... FOR UPDATE` on the project row); the end date is on or after the
   start date. Administrators and the project's lead create, edit, start, complete and delete sprints; members of the
   project move its tasks between the backlog and its planned or active sprints. Only a planned sprint can be
   deleted, and its tasks go back to the backlog. A closed sprint takes no tasks and cannot be edited.
3. **Start** writes the day's snapshot at once (what was committed). **Complete** asks where the unfinished tasks go
   (the backlog, or a planned sprint of the same project), records each in `sprint_carryovers`, writes the final
   snapshot and closes the sprint, in one transaction. A closed sprint's report reads its snapshots and carryovers,
   so a later change to one of its tasks never rewrites it.
4. **The daily job** `sprints.snapshot` writes each active sprint's snapshot once a day (a second run the same day
   writes nothing).
5. **The backlog page** (`sprints.backlog`): pick a project; its active sprint, planned sprints and backlog (tasks in
   no sprint and not done), each with its task count and points (each section's task list **10 a page**; assignees with
   the shared avatar); tasks move through a Move to Sprint menu (and by
   dragging on a desktop, if the demo shows it); New Sprint, Edit, Start, Complete.
6. **The board** (WP8's, not paged: each column shows all its tasks) gains a Sprint filter, set to the project's active sprint when one project is chosen; a card
   shows its points. The task's dialog gains Sprint and Points.
7. **The sprint's dialog**: goal, dates, days left, committed, done and carried over (tasks and points), and the
   burndown as D4 drew it.
8. **Printout**: Print on a sprint (`sprint-report`: goal, dates, the numbers, the burndown, the done tasks, the
   carried-over tasks), in the preview.
9. Seeds: `008_sprints.sql` (grants to Developer: `sprints.backlog` view, add, edit; the service limits add, start
   and complete to leads); `demo/008_sprints.sql`: a closed sprint with its snapshots and carryovers, an active sprint
   halfway through, a planned sprint and a backlog, with points on most tasks.
10. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/sprints-walkthrough.js` (within 5 minutes): one active sprint per project (a second Start refused, also
when two are started at once); a member refused creating, starting and completing a sprint but allowed to move tasks;
another project's task refused; Complete sending unfinished tasks to the backlog and to a planned sprint; a closed
sprint's report unchanged after one of its tasks is edited; the snapshot job run twice on the same day writing once;
the sprint report opening with pages; audit rows. Every existing walkthrough still passes. Look at every page at 1440
and 390 px, light and dark.

### Report
`docs/reports/WP9.md`, then tell the owner.

---

## WP10 `time-tracking`: time logged against projects and tasks

- **Branch:** `time-tracking` · **Needs merged first:** WP8, D4
- **AI session:** Sonnet 5.5, effort high · **Size:** M · **Migration block:** `10` · **Seed:** `009_time.sql`

### Read first
- `CONVENTIONS.md`: *Sprints, time and billing*, *Database*, *Access, audit and modules*.
- D4's demo (My Time, the timer, Log Time, the task's Time tab, Team Time) and `docs/reports/D4.md`; D4's
  `timesheet` template; `docs/reports/WP3.md` (membership and leads) and `docs/reports/WP8.md` (the task's dialog).
- D5's demo: Start Timer and Log Time from a task, Stop opening Log Time with the task, the Export button on My Time
  and Team Time, and Team Time's note of billable time not yet invoiced (`docs/design/README.md`, *The gaps closed (D5)*).

### Build (as the demo shows)
1. **Tables**: `time_entries` (person, project, task or none, work date, minutes, note, billable, and `invoice_id`, a
   column left empty for WP11, which adds its foreign key) and `time_timers` (at most one row a person: project,
   task, started at, note).
2. **Rules in the service**: a person logs time on the projects they are a member of (administrators on any); the
   task must belong to the entry's project; from 1 to 1,440 minutes an entry, and 1,440 in all for a person's day; no
   future dates; the author edits and deletes their own entries, administrators anyone's; an entry older than
   `time.edit_days` (a setting, placeholder 31) is added or changed only by an administrator. **An entry with an
   `invoice_id` cannot be changed or deleted by anyone** (WP11 sets it).
3. **My Time** (`time.mine`): a week from Monday, each day's entries and total, the week's total and its billable
   part; previous and next week; Log Time (date, project, task, hours and minutes, note, Billable ticked by default);
   on a phone, one day at a time.
4. **The timer**: Start (project, task, note) stores `started_at` on the server, so it survives a reload or another
   device; the page shows the time running from it (nothing runs on the server); Stop opens Log Time filled with the
   start date and the minutes elapsed, rounded up, for the person to check and save. One timer a person.
5. **The task's dialog** (WP8's) gains a Time tab: the time logged on the task, by person, and Log Time.
6. **Team Time** (`time.team`): administrators see everyone's entries, a lead those on the projects they lead, anyone
   else none; filters: person, project, dates, billable; totals by person and by project; **10 a page**; each person
   with the shared avatar (the totals by person included; so is the task's Time tab).
7. **Printout**: Print on My Time and Team Time (`timesheet`: a person or a project over a period, the entries by
   date, daily and total hours, billable and not), in the preview.
8. Seeds: `009_time.sql` (grants to Developer: `time.mine` view, add, edit, delete; `time.team` view; the
   `time.edit_days` setting); `demo/009_time.sql`: two weeks of entries for the demo developers on the demo projects,
   billable and not, and a running timer.
9. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/time-walkthrough.js` (within 5 minutes): a non-member refused; another project's task refused; the minute
and day limits; a future date refused; the edit window (an author refused past `time.edit_days`, an administrator
allowed); an entry with an `invoice_id` (set directly in the database) refused to everyone; the timer surviving a
reload, and Stop filling Log Time; Team Time for an administrator, a lead and a member; the timesheet opening with
pages; audit rows. Every existing walkthrough still passes. Look at every page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP10.md`, then tell the owner.

---

## WP11 `billing`: rates, invoices and payments

- **Branch:** `billing` · **Needs merged first:** WP10
- **AI session:** Opus 5.5, effort high · **Size:** L · **Migration block:** `11` · **Seed:** `010_billing.sql`

### Read first
- `CONVENTIONS.md`: *Sprints, time and billing* (above all money and invoice numbers), *Database*, *Printouts*.
- D4's demo (Rates and Billing Details, Invoices, the invoice's dialog as a draft and once issued, Add Time, Issue,
  Void, Record Payment, E-mail Invoice) and `docs/reports/D4.md`; D4's `invoice` and `billing-report` templates;
  `docs/reports/WP10.md` (time entries and their lock).
- D5's demo: the journey from Team Time (Draft an Invoice with that time) through Issue to Record Payment; the
  invoice e-mail and the overdue-invoices note (`#emails`); the dashboard's invoice tiles. The Invoices page carries
  **Export** (invoices) and **Export Payments**, administrators only (`docs/reports/D5.md`, follow-up of 10/12/2026).

### Build (as the demo shows)
1. **Tables**: `billing_clients` (client, bill-to text, invoice e-mail); `billing_rates` (a client, a project, or a
   project and a person; hourly rate; valid from); `invoices` (number, empty until issued; client; project or none;
   period; status: draft, issued or void, a code enum; issue and due dates; currency, subtotal, tax rate, tax and
   total, frozen at issue; void reason); `invoice_lines` (invoice, order, description, quantity, unit price, amount,
   kind: time or fixed, and for a time line its person and project); `invoice_payments` (invoice, date, amount,
   method, reference); `invoice_sequences` (year, last number); `ref_payment_method` (a Static Table). The foreign
   key from `time_entries.invoice_id` to `invoices`.
2. **Rates**: a time entry's rate is the most specific one valid on its date: the project's rate for that person, then
   the project's, then the client's, then the `billing.default_rate` setting. An entry with no rate stops Issue and is
   named.
3. **A draft**: New Invoice (client, optionally one project, period). **Add Time** lists that client's (and project's)
   billable entries in the period that are on no invoice; the chosen ones are attached (`invoice_id` set, which locks
   them, WP10). One time line per person, project and rate, its amount the minutes × the rate ÷ 60, rounded once, half
   up, to the minor unit. Fixed lines by hand. Entries and lines can be removed. The draft's PDF opens in the preview
   marked DRAFT. Deleting a draft releases its entries.
4. **Issue** (`billing.invoices`, approve), in one transaction: the year's next number (`SELECT ... FOR UPDATE` on
   `invoice_sequences`) as `<billing.invoice_prefix>-<year>-<0001>`; the issue date; the due date
   (`billing.payment_days`, placeholder 30); the currency and tax rate copied from the settings; the lines and totals
   frozen. **An issued invoice never changes.** Numbers are never reused, not even after a void.
5. **Void** (approve, with a reason): the invoice keeps its number and lines, shows VOID, takes no payments, and
   releases its entries for a new invoice.
6. **Payments**: Record Payment (date, amount, method, reference), never more than the balance; a wrong payment is
   removed by an administrator, with a reason. Paid, part paid and overdue are worked out from the payments and the
   due date, never stored.
7. **E-mail Invoice**: the PDF to the client's invoice e-mail from the company mailbox, after a confirmation that
   names the address; audited (who, when, to which address). A failure to send changes nothing and says so.
8. **The daily job** `billing.overdue` e-mails the administrators the invoices that became overdue that day, once a
   day.
9. **Pages**, built to the demo as redesigned on 09/12/2026 (tables, no stacked cards), and **the table-only list**:
   add it to `public/js/ui/list-view.js` (a `listView` with no `card` renderer draws the table at every width; a column
   with `phone: false` hides below 760 px; a column's `w` may carry `phone:w-[..]`), and a `summary-strip.js` part
   (`docs/design/components.md`).
   - **Invoices** (`billing.invoices`; filters client, status, year; **10 a page**; the payments, rates and Add Time
     lists too; the Add Time picker's person header rows and the History table's people use the shared avatar): one summary strip (Outstanding,
     Overdue, Paid This Month) and a table. Desktop columns: Invoice (number, monospace), Client, Issued, Due, Status,
     Total, Balance. Phone: Invoice (the client in small text under it), Status, Total. A row opens the invoice's dialog.
   - **The invoice's dialog**: `facts` rows (client, project, period, issued, due, total, paid, balance, bill-to,
     invoice e-mail), the lines table, the payments table (date, method, reference, amount), and a **History** table
     (created, issued, e-mailed and to whom, payments recorded, voided: who and when, from the audit trail). A draft
     keeps Add Time, Add Fixed Line, Preview, Issue and Delete Draft. **Add Time** is one table: a header row per
     person (tick, name, hours × rate, amount) with their entries under it.
   - **Rates and Billing Details** (`billing.rates`): a table of every client: Client, Invoice E-mail, Client Rate
     (current), Project and Person Rates (how many in force), Changed (the latest rate's start date); "Not set" where a
     client has no details. Phone: Client and Client Rate. A row opens a dialog with the bill-to text and e-mail as
     facts and every rate in one table with its history (applies to, rate per hour, from, to, Current or Ended), with
     Edit Details (Add Details when none) and Add Rate.
   - Money right-aligned with the currency code, two decimals and thousands separators; tokens only. The layout rules
     hold (no broken words; `t.layoutIssues(page)` in the walkthrough, at 390 px for every page and dialog).
10. **Printouts**: `invoice` (the company's details and payment details from the settings, the bill-to text, the lines,
    the totals, and an optional appendix of the time entries) and `billing-report` (the invoices of a period by
    client: issued, paid, outstanding, overdue), in the preview.
11. Seeds: `010_billing.sql` (no grants to Developer: billing is the Administrator's; the payment methods; the settings
    `billing.currency`, `billing.tax_rate`, `billing.payment_days`, `billing.invoice_prefix`, `billing.default_rate`,
    `billing.company_details` and `billing.payment_details`, all placeholders); `demo/010_billing.sql`: rates for the
    demo clients and projects, and invoices in every state (draft, issued, part paid, paid, overdue, void), all with
    invented details.
12. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/billing-walkthrough.js` (within 5 minutes): a Developer refused every billing route; the rate order (a
person on a project, the project, the client, the default) on four entries; amounts and totals exact to the minor
unit on awkward minutes (for example 7 and 50 minutes at an odd rate); an entry on one invoice refused for a second;
two invoices issued at once getting consecutive numbers; an issued invoice refused any change; Void releasing its
entries and keeping its number; a payment over the balance refused; paid, part paid and overdue worked out
correctly; the overdue job run twice on the same day sending once; the invoice and the billing report opening with
pages; audit rows. Every existing walkthrough still passes. Look at every page at 1440 and 390 px, light and dark.

### Report
`docs/reports/WP11.md`, then tell the owner.
