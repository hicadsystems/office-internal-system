---
title: Tasks
summary: The board, the list and My Tasks, and how to write, move and discuss a task.
order: 50
module: tasks
---

Every task belongs to a project and has a key, such as FLT-3. The key never changes and is never used again.

Everyone reads and comments on every task. To add or change a project's tasks you must be one of its members, one of its leads or an administrator.

## The Board {#tasks-board screen=tasks.board}

The board shows one project's tasks in columns, one for each status. The columns are grouped as **To Do**, **In Progress** and **Done**.

![The board](shot:tasks-board-page)

A card shows the task's key and title, its points, priority and due date, how many subtasks are done, how many comments it has, and who it is assigned to. A due date turns amber two days before, and red once it has passed.

### Choose what the board shows {#tasks-board-filters}

1. Open [Tasks](#tasks/board). It opens at **Board**.
2. Choose the **Project**.
3. Choose a sprint, or **Every Task**. When the project has an active sprint, the board opens on it.
4. On a desktop, narrow it by assignee, type or priority.

### Move a task {#tasks-move needs="tasks.board edit"}

1. On a desktop, drag the card to another column. The change is saved at once.
2. Without a mouse, or on a phone, press **Move** on the card. On a desktop it shows when you point at the card.
3. Press the new status. ![Moving a task](shot:tasks-move-dialog)

On a phone the board shows one column at a time. Press a chip above the cards to change it.

## The List and My Tasks {#tasks-list screen=tasks.list}

![The task list](shot:tasks-list-page)

### Find a task {#tasks-find}

1. Open [Tasks](#tasks/list) at **List**.
2. Type a key, such as FLT-3, or part of a title in the search box.
3. To narrow the list, choose a project, assignee, status, priority or type. On a phone, press **Filter** first.
4. Press a row to open the task.

### See your own tasks {#tasks-mine}

1. Open [My Tasks](#tasks/mine). It holds the tasks assigned to you that are not done.
2. Start at the top. They come under **Overdue**, **Due This Week** and **Later**.

![My Tasks](shot:tasks-mine-page)

The system also e-mails you: when someone assigns you a task, when someone mentions you, and each day you have tasks overdue or due tomorrow.

### Print the task report {#tasks-print}

1. Choose the filters on the list.
2. Press **Print**. The report opens in the preview, grouped by project. If you chose no status, it leaves out the tasks that are done.

## One Task {#tasks-one-task screen=tasks.list}

Press a task anywhere to open it. Its description, subtasks and comments are on the left, and its details beside them.

![A task](shot:tasks-dialog)

### Add a task {#tasks-add needs="tasks.list add"}

1. Press **New Task** on the board, the list, the backlog or a project's **Tasks** tab.
2. Fill in the form. ![The New Task form](shot:tasks-new-form)
3. Press **Add Task**. The task opens with its new key.

| Field | What to enter | Needed |
| --- | --- | --- |
| **Project** | Only the open projects you belong to are offered. | Yes |
| **Type** | Feature, Bug, Chore or Support. | Yes |
| **Title** | What is to be done, in a line. | Yes |
| **Description** | What someone else would need to know to do it. | No |
| **Status**, **Priority** | They start as **To Do** and **Normal**. | Yes |
| **Assignee** | Who will do it. They get an e-mail. | No |
| **Due Date** | As dd/mm/yyyy, or picked from the calendar. | No |
| **Sprint** | A planned or active sprint. Empty puts it in the backlog. | No |
| **Points** | How big it is, from 0 to 100. | No |
| **Parent Task** | Choose one to make this a subtask. | No |

### Change a task {#tasks-edit needs="tasks.list edit"}

1. Open the task.
2. To change only its status, choose another in **Status**. It is saved at once.
3. For anything else, press **Edit**, change it and press **Save**.

### Split a task into subtasks {#tasks-subtasks needs="tasks.list add"}

1. Open the task and press **Add Subtask**.
2. Type the **Title** and choose an **Assignee** if you know who.
3. Press **Add Subtask**.

A subtask has its own key and status. It cannot have subtasks of its own, and it goes wherever its parent goes.

### Comment and mention someone {#tasks-comment}

1. Open the task and find **Comments**.
2. Write in the box. To call someone's attention, type `@` and their username, such as `@dev1`.
3. Press **Comment**. Each person you mentioned gets an e-mail.

You can correct your own comments: press **Edit** on the comment. A comment cannot be deleted.

**Activity**, beside **Comments**, lists every change to the task and who made it.

### Work on a task {#tasks-work needs="time.mine add"}

**Work on This Task** in the task's details has these buttons for the project's members:

- **Move to Sprint** puts it in a planned or active sprint, or back in the backlog. It shows only when the project has such a sprint.
- **Start Timer** counts your time on it. See [The Timer](#time-timer).
- **Log Time** records time you have already spent. The **Time** tab shows everyone's.

### Delete a task {#tasks-delete needs="tasks.list edit"}

Only an administrator or one of the project's leads sees **Delete**.

1. Open the task and press **Delete** at the bottom.
2. Read the message and press **Delete**. Its subtasks go with it.

```shot tasks-board-page
open: #tasks/board?project=1
as: dev1
crop: #app-main
marks:
  1: css [data-board-filters] .custom-dropdown-wrapper | The project
  2: css [data-board] [data-key="FLT-3"] | A task: press its title to open it
```

```shot tasks-move-dialog
open: #tasks/board?project=1
as: dev1
do:
  - desktop press: Tab
  - phone click: button "Move FLT-3"
  - desktop click: css [data-move="FLT-3"]
  - wait: css [role=dialog] [data-status]
crop: modal
marks:
  1: css [role=dialog] [data-status="IN_REVIEW"] | Press the new status
```

```shot tasks-list-page
open: #tasks/list
as: dev1
crop: #app-main
marks:
  1: css input[name="q"] | A key or part of a title
  2: button "New Task" | Add a task
```

```shot tasks-mine-page
open: #tasks/mine
as: dev1
crop: #app-main
marks:
  1: css [data-group="Overdue"] article | A task past its due date
```

```shot tasks-dialog
open: #tasks/list?open=3
as: dev1
do:
  - wait: css [data-comment]
crop: modal
marks:
  1: button "Add Subtask" | Split the task
```

```shot tasks-new-form
open: #tasks/list
as: dev1
do:
  - click: button "New Task"
  - fill: css input[name="title"] = Depot filter on the fuel report
crop: modal
marks:
  1: css input[name="title"] | What is to be done
  2: button "Add Task" | Saves it and gives it a key
```
