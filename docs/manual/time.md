---
title: Time
summary: Log your time, use the timer, print a timesheet, and read your team's time.
order: 70
module: my-time
---

Time is logged on a project, and on a task when there is one. Billable time is what a client is invoiced for.

## My Time {#time-my-time screen=time.mine}

[My Time](#time/mine) shows your week from Monday, a day to a column. At the top are the week's total, the billable time and the rest.

![My Time](shot:time-my-week)

On a phone you see one day. Press another day in the strip to change it.

### Log time {#time-log needs="time.mine add"}

1. Open [My Time](#time/mine) and press **Log Time**. On a desktop, **Log** under a day fills in that day.
2. Check the **Date**. It cannot be in the future.
3. Choose the **Project**. Only those you belong to are offered.
4. Choose the **Task** if there was one.
5. Enter the hours and minutes in **Time**.
6. Turn **Billable** off if the client should not pay for it, such as for a stand-up.
7. Write what you did in **Note**. ![The Log Time form](shot:time-log-form)
8. Press **Log Time**.

A day holds 24 hours at most, over all your entries.

### Correct or delete an entry {#time-correct needs="time.mine edit"}

1. On [My Time](#time/mine), press the entry.
2. Change what is wrong and press **Save**. To remove it, press **Delete**.

An entry with a lock is on an invoice and cannot change. After 31 days only an administrator can add or change an entry. The company may set a different number.

### Print your timesheet {#time-print}

1. Go to the week you want with the arrows at the top. **This Week** brings you back.
2. Press **Print**. The timesheet opens in the preview.

**Export** saves the same week for Excel.

## The Timer {#time-timer screen=time.mine}

The timer counts for you while you work. You have one at a time.

![The timer running](shot:time-timer-running)

### Start the timer {#time-timer-start needs="time.mine add"}

1. Open [My Time](#time/mine) and find **Timer**.
2. Choose the **Project** and the **Task**, and write a **Note**.
3. Press **Start Timer**. On a desktop it also shows at the top of every page.

You can also press **Start Timer** inside a task. The timer goes on if you close the browser or change device.

### Stop the timer {#time-timer-stop needs="time.mine add"}

1. Press **Stop** on [My Time](#time/mine), or **Stop Timer** inside the task. **Log Time** opens, filled in, with the minutes rounded up.
2. Check it and press **Log Time**.

> **Important:** Stopping the timer does not save your time. If you press **Cancel** in the form, that time is lost.

## Team Time {#time-team screen=time.team}

[Team Time](#time/team) shows a lead the time logged on the projects they lead, and an administrator everyone's. If you lead no project, the page is empty.

![Team Time](shot:time-team-page)

### Read your team's time {#time-team-read}

1. Open [Team Time](#time/team). It starts with this month.
2. Change **From** and **To** for other dates.
3. Choose a person, a project, or billable time only. On a phone, press **Filter** first.
4. Read the totals under **By Person** and **By Project**, then the entries.
5. Press an entry to see its details.

NB beside a time means not billable. A lock means it is on an invoice.

### Print a timesheet for a client {#time-team-print}

1. Set the dates and choose the project or the person.
2. Press **Print**. The timesheet holds everything the filters match.

### Bill the time that is waiting {#time-team-bill needs="billing.invoices add"}

A line above the list says how many billable hours are on no invoice.

1. Press **Show Them** to list only those entries.
2. Press **Draft an Invoice**, and go on as [Draft an invoice](#billing-draft) says.

```shot time-my-week
open: #time/mine
as: dev1
crop: #app-main
marks:
  1: button "Log Time" | Record time by hand
  2: css [data-week-totals] | The week's totals
```

```shot time-log-form
open: #time/mine
as: dev1
do:
  - click: button "Log Time"
  - fill: css input[name="h"] = 2
  - fill: css input[name="m"] = 30
  - fill: css [role=dialog] input[name="note"] = Depot filter on the fuel report
crop: modal
marks:
  1: css [data-time-field] input[name="h"] | Hours, then minutes
  2: css [role=dialog] input[name="note"] | What you did
```

```shot time-timer-running
open: #time/mine
as: dev1
crop: #app-main [data-timer-card]
marks:
  1: button "Stop" | Ends it and opens Log Time
```

```shot time-team-page
open: #time/team
as: lead1
crop: #app-main
marks:
  1: css input[name="from"] | The first day
  2: button "Print" | The timesheet, as filtered
```
