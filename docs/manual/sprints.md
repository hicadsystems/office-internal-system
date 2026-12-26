---
title: Backlog and Sprints
summary: Plan a sprint from the backlog, start it, complete it and read its report.
order: 60
module: sprints
---

A sprint is a short period with a goal and the tasks that serve it. The backlog is every task that is in no sprint and not done.

Leads and administrators plan, start and complete sprints. The project's members move tasks in and out of them.

## The Backlog Page {#sprints-backlog screen=sprints.backlog}

[Backlog and Sprints](#sprints) shows one project at a time: its active sprint, its planned sprints, its backlog and its closed sprints.

![Backlog and Sprints](shot:sprints-backlog-page)

### Put tasks in a sprint {#sprints-move-task needs="sprints.backlog edit"}

1. Open [Backlog and Sprints](#sprints) and choose the **Project**.
2. On a desktop, drag a task from the backlog onto the sprint.
3. Without a mouse, or on a phone, press the three dots on the task and press the sprint's name. ![Moving a task to a sprint](shot:sprints-move-dialog)

To take a task out, move it to **The backlog** the same way. A subtask goes with its parent.

The line at the top of each sprint adds up its tasks and points, so you can see when it is full.

## Running a Sprint {#sprints-running screen=sprints.backlog}

Only an administrator or one of the project's leads sees these buttons.

### Plan a sprint {#sprints-new needs="sprints.backlog add"}

1. Open [Backlog and Sprints](#sprints), choose the project and press **New Sprint**.
2. Type a **Name**, such as "Sprint 4". A project uses each name once.
3. Enter the **Start Date** and the **End Date**.
4. Write the **Goal** in a sentence.
5. Press **Add Sprint**. It shows as **Planned**. Now put tasks in it.

![Planning a sprint](shot:sprints-new-form)

To correct it, press the pencil on the sprint. A planned sprint can also be deleted there, and its tasks go back to the backlog.

### Start a sprint {#sprints-start needs="sprints.backlog edit"}

1. Check its tasks and points. Starting records them as what the team committed to.
2. Press **Start** on the planned sprint.
3. Read the message and press **Start**. The sprint is **Active**.

A project has one active sprint at a time. If **A Sprint Is Already Active** shows, complete that one first.

### Complete a sprint {#sprints-complete needs="sprints.backlog edit"}

1. Press **Complete** on the active sprint. The page says how many tasks are done and lists the others. ![Completing a sprint](shot:sprints-complete-dialog)
2. Choose where the unfinished tasks go in **Move the unfinished tasks to**: a planned sprint, or the backlog.
3. Press **Complete Sprint**.

> **Important:** A closed sprint cannot be reopened.

## The Sprint Report {#sprints-report screen=sprints.backlog}

### Read a sprint's progress {#sprints-read}

1. Press the sprint's name.
2. Read the figures: **Committed** is what it started with, **Done** what is finished, and **Carried Over** what moved on when it closed.
3. Read the **Burndown**. The solid line is the points left each day, and the dashed line is the steady pace. Above the dashed line, the sprint is behind.

![A sprint's figures and burndown](shot:sprints-dialog)

A closed sprint keeps its own record. Later changes to its tasks do not change it.

### Print the report {#sprints-print}

1. Press the sprint's name and then **Print**. For a closed sprint you can also press **Print** beside it, under **Closed Sprints**.
2. Press **Download PDF** or **Print** in the preview.

A planned sprint has no report until it starts.

```shot sprints-backlog-page
open: #sprints?project=1
as: lead1
crop: #app-main
marks:
  1: button "New Sprint" | Plan a sprint
  2: button "Complete" | Close the active sprint
```

```shot sprints-move-dialog
open: #sprints?project=1
as: lead1
do:
  - click: button "Move FLT-7 to a sprint"
  - wait: css [data-move-sprint] button
crop: modal
marks:
  1: css [data-move-sprint] [data-sprint="3"] | Press where it goes
```

```shot sprints-new-form
open: #sprints?project=1
as: lead1
do:
  - click: button "New Sprint"
  - fill: css input[name="name"] = Sprint 4
  - fill: css textarea[name="goal"] = Depot totals and the driver's own trips
crop: modal
marks:
  1: css input[name="name"] | Its name
  2: css textarea[name="goal"] | What it is for
  3: button "Add Sprint" | Saves it as planned
```

```shot sprints-complete-dialog
open: #sprints?project=1
as: lead1
do:
  - click: button "Complete"
  - wait: button "Complete Sprint"
crop: modal
marks:
  1: css [data-unfinished] | The tasks not done
  2: button "Complete Sprint" | Closes the sprint
```

```shot sprints-dialog
open: #sprints?project=1
as: lead1
do:
  - click: css [data-open-sprint="2"]
  - wait: css [data-burndown]
crop: modal
marks:
  1: css [data-sprint-stats] | The sprint's figures
  2: button "Print" | The sprint report
```
