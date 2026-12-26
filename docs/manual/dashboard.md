---
title: Dashboard
summary: Read the office at a glance, open the list behind a figure, and export a list.
order: 10
module: dashboard
---

## The Dashboard {#dashboard-page screen=dashboard.home}

The Dashboard opens when you sign in. It shows what is active, what is due and what is late, and each figure opens the list it counts.

![The Dashboard](shot:dashboard-overview)

Four large figures open the page. You see the ones for the screens you may open.

| Figure | What it counts |
| --- | --- |
| {needs="projects.list view"} **Active Projects** | Projects being worked on now, with how many projects there are in all. |
| {needs="hosting.domains view"} **Renewals Due** | Domains, SSL certificates and servers that renew in the next 30 days, or are past their date. A domain and its certificate count as two. |
| {needs="projects.list view"} **Deployments** | Deployments logged in the last 7 days. |
| {needs="projects.works-done view"} **Works Done** | Completed projects, with how many were completed this year. |

Under them is **At a glance**, a row of small cards. On a phone, swipe it. On a computer, press the arrows above it when there are more cards than fit.

| Card | What it counts |
| --- | --- |
| {needs="tasks.list view"} **My Open Tasks** | Tasks assigned to you and not done, and how many are overdue. |
| {needs="sprints.backlog view"} **Active Sprints** | Sprints running now in your projects, and when the next one ends. |
| {needs="time.mine view"} **My Hours This Week** | Time you logged since Monday, and how much of it is billable. |

A card that needs attention comes first and has a coloured icon: amber for soon, red for late. When nothing is late, no card is coloured.

At the bottom are the five latest **Recent Deployments** and the five soonest **Renewals**. Press a row to open what it names, or **View All** for the list.

### Open the list behind a figure {#dashboard-open-figure}

1. Press the figure or the card. Its list opens, already filtered.
2. Read the blue strip above the list. It says what the list is filtered to.
3. Press **Clear Filter** in the strip to see the whole list.

![A list opened from the Dashboard, with its filter strip](shot:dashboard-filter-strip)

### Start a project from the Dashboard {#dashboard-new-project needs="projects.list add"}

1. Press **New Project** at the top.
2. Fill in the form as [Add a project](#projects-add) says.

## The Administrators' Figures {#dashboard-administrators screen=dashboard.home needs="billing.invoices view, vault.operations view"}

Administrators have five more cards in **At a glance**. Nobody else is sent them.

![The administrators' figures](shot:dashboard-administrators-tiles)

| Figure | What it says | Where it leads |
| --- | --- | --- |
| **Secrets Not Rotated** | Secrets whose value has not changed for longer than the company allows. | The [Vault](#vault), filtered |
| **Last Restore Drill** | When a backup was last proved to work. | [Restore Drill and Keys](#vault/operations) |
| **Unbilled Hours** | Billable time that is on no invoice yet. | [Team Time](#time/team), filtered |
| **Outstanding Amount** | What clients still owe on issued invoices. | [Invoices](#billing/invoices), filtered |
| **Overdue Invoices** | How many invoices are past their due date, and the amount late. | [Invoices](#billing/invoices), filtered |

## Exporting a List {#dashboard-exports}

A list with an **Export** button can be saved as a file for Excel or another program.

### Export a list {#dashboard-export-list}

1. Open the list and choose its search and filters.
2. Press **Export**.
3. Choose **Excel (.xlsx)** or **CSV (.csv)**.
4. Read **Columns** to see what the file will hold. ![The export dialog](shot:dashboard-export-dialog)
5. Press **Download**. Your browser saves the file.

The file holds every row the search and filters match, not only the 10 on the screen. It holds nothing you could not already see, and never a password.

These pages have it:

- {needs="projects.list view"} [Projects](#projects), and a project's **Environments and Deployments** tab
- {needs="projects.clients view"} [Clients](#clients)
- {needs="projects.works-done view"} [Works Done](#/works-done)
- {needs="tasks.list view"} [Tasks](#tasks/list): the board, the list and My Tasks
- {needs="time.mine view"} [My Time](#time/mine) and Team Time
- {needs="hosting.servers view"} [Servers](#servers) and Domains
- {needs="billing.invoices view"} [Invoices](#billing/invoices): the invoices, and **Export Payments** for their payments
- {needs="vault.offboarding view"} [Offboarding Report](#vault/offboarding): the names of the secrets, never their values

```shot dashboard-overview
open: #dashboard
as: lead1
crop: #app-main
marks:
  1: css [data-tile="Active Projects"] | A figure: press it to open its list
  2: css [data-glance-row] [data-tile]:first-child | A card: the ones that need attention come first
```

```shot dashboard-filter-strip
open: #projects?filter=active
as: lead1
crop: #app-main
height: 420
marks:
  1: css [data-filter-strip] | What the list is filtered to, and Clear Filter
```

```shot dashboard-administrators-tiles
open: #dashboard
as: admin
crop: #app-main section:has([data-glance-row])
marks:
  1: css [data-tile="Overdue Invoices"] | A red card is late
```

```shot dashboard-export-dialog
open: #projects
as: lead1
do:
  - click: button "Export"
  - wait: button "Download"
crop: modal
marks:
  1: css [data-format="xlsx"] | Excel
  2: css [data-format="csv"] | CSV
  3: button "Download" | Saves the file
sources:
  - public/js/ui/export-dialog.js
```
