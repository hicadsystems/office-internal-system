---
title: Projects
summary: Add a project and keep its details, members, repos, stack and links.
order: 20
module: projects
---

A project is one record from its first day to delivery. Its hosting, passwords, tasks and time all hang from it.

Everyone sees every project. Who may change one depends on their place in it:

- **A member** corrects its details, repos and stack, works on its tasks and logs deployments.
- **A lead** does all of that, and also manages its members, links, environments, production passwords and logo.
- **An administrator** may do anything on any project.

## The Projects List {#projects-list screen=projects.list}

![The Projects list](shot:projects-list-page)

### Find a project {#projects-find}

1. Open [Projects](#projects).
2. Type part of its name in **Search projects**.
3. To narrow the list, choose a **Status**, **Client**, **Type** or **Lead**. On a phone, press **Filter** first.
4. Press the project's row to open its record.

Completed projects are also in [Works Done](#/works-done).

### Add a project {#projects-add needs="projects.list add"}

The client must be on file first. If it is not, ask an administrator to add it.

1. Open [Projects](#projects) and press **New Project** at the top. On a phone, press the round **+** button.
2. Fill in the form. The fields marked with a star are needed. ![The New Project form](shot:projects-new-form)
3. Press **Add Project**. The project opens at **Members**.
4. Follow **Set Up This Project** at the top. Each step opens its tab, and is ticked when it is done.

| Field | What to enter | Needed |
| --- | --- | --- |
| **Name** | The name everyone will know it by. | Yes |
| **Client** | The company it is for. | Yes |
| **Task Key Prefix** | 2 to 6 capital letters that no other project uses. With FLT, its tasks are FLT-1, FLT-2 and so on. It cannot change once the project has a task. | Yes |
| **Project Type** | What is being built, such as a website. | Yes |
| **Engagement Type** | New work, an improvement, a migration or maintenance. | Yes |
| **Status** | Where it stands now. A new project starts as **Planned**. | Yes |
| **Lead** | The person who runs it. | Yes |
| **Start Date**, **End Date** | As dd/mm/yyyy, or picked from the calendar. | No |
| **Description** | What it does, in a sentence. | No |
| **Logo** | A JPEG, PNG or WebP picture of 2 MB at most. It shows only if you are an administrator or you chose yourself as the lead. | No |

### Keep an old system on record {#projects-legacy-stub needs="projects.list add"}

A legacy stub is a short record of an old system, so that its server, files and passwords are not forgotten. It has no tasks or dates, and reports leave it out.

1. Open [Projects](#projects) and press **New Legacy Stub** under the list.
2. Type its name in **Name**, and choose its **Client** if it has one.
3. Press **Add Legacy Stub**. Its record opens.

The list leaves legacy stubs out. Press **Show Legacy Stubs** under the list to see them.

## A Project's Record {#projects-record screen=projects.list}

The top of the record shows the project's logo, name, status, client and leads. The rest is in tabs. On a phone the tabs are a row of chips: swipe it to see more.

![A project's record](shot:projects-record-overview)

| Tab | What it holds |
| --- | --- |
| **Overview** | The details, and **Where It Runs**: each address with its last deployment. |
| **Members** | Who works on it, and who leads it. |
| **Repos** | Where its code is kept. |
| **Stack** | The technologies it is built with. |
| **Environments and Deployments** | Where it runs and what was put there. See [A Project's Environments](#hosting-environments). |
| {needs="vault.secrets view"} **Secrets** | Its passwords and keys. See [A Project's Secrets](#vault-project-secrets). |
| {needs="tasks.list view"} **Tasks** | Its tasks. See [Tasks](#tasks-one-task). |
| **Links** | The projects it extends, replaces or was migrated from. |
| **Activity** | Every change to it, in plain words, newest first. |

### Correct a project's details {#projects-edit needs="projects.list edit"}

1. Open the project and press **Edit** at the top. You see it only if you are a member, a lead or an administrator.
2. Change what is wrong.
3. Press **Save**.

### Add, change or remove a project's logo {#projects-logo needs="projects.list edit"}

The logo stands for the project everywhere in the system. Without one, its task key prefix is shown. Only an administrator or one of its leads may change it.

1. Open the project and press **Edit**.
2. Find **Logo** at the end of the form.
3. Press **Choose**, or **Replace** if it has one, and pick a JPEG, PNG or WebP picture of 2 MB at most. To take the logo away, press **Remove**.
4. Press **Save**. The picture is cropped to a square, and a transparent background stays transparent.

### Complete a project {#projects-complete needs="projects.list edit"}

1. Open the project and press **Edit**.
2. Set **Status** to **Completed**.
3. Press **Save**. Today becomes its completion date, and it joins [Works Done](#/works-done).

### Reopen a completed project {#projects-reopen needs="projects.list edit"}

Only an administrator or one of its leads can do this.

1. Open the project and press **Reopen** at the top.
2. Read the message and press **Reopen**. The project is **In Progress** again and leaves Works Done.

Its completion date is cleared, but **Activity** still shows when it was first completed.

### Print a project sheet {#projects-print}

1. Open the project and press **Print**.
2. Press **Download PDF** or **Print** in the preview.

The sheet holds the details, members, repos, stack and environments. It never holds a password.

### Delete a project {#projects-delete needs="projects.list delete"}

Delete only a project added by mistake. One that was stopped is better set to **Cancelled**.

1. Open the project and press **Edit**.
2. Press **Delete** at the bottom of the form.
3. Read the message and press **Delete**. The project leaves every list and report.

## Members {#projects-members screen=projects.list}

Being a member lets a person work on the project and see its development and staging passwords. Production passwords need more: see [Production Grants](#vault-grants).

![The Members tab](shot:projects-members-tab)

Only an administrator or one of the project's leads can add, change or remove members.

### Add a member {#projects-add-member needs="projects.list edit"}

1. Open the project and press **Members**.
2. Press **Add Member**.
3. Choose the **Person** and their **Project Role**, **Member** or **Lead**. A project can have more than one lead.
4. Press **Add Member**.

### Make a member a lead, or a lead a member {#projects-change-role needs="projects.list edit"}

1. On **Members**, press the shield button beside the person.
2. Read the message and press **Make Lead** or **Make Member**.

A project that is planned, active or on hold keeps at least one lead. Name the new lead before you change the old one.

### Remove a member {#projects-remove-member needs="projects.list edit"}

1. On **Members**, press the bin beside the person.
2. Read the message and press **Remove**. They lose the project's passwords at once. Their account stays.
3. {needs="vault.offboarding view"} The system offers the [Offboarding Report](#vault-offboarding), which lists every password they saw. Press **Open Offboarding Report** if those passwords should change.

## Repos and Stack {#projects-repos-stack screen=projects.list}

### Add a repo {#projects-add-repo needs="projects.list edit"}

1. Open the project and press **Repos**, then **Add Repo**.
2. Paste the repository's address in **URL**.
3. Type what it holds in **Label**, such as "Web app", and choose the **Provider**.
4. Check the **Default Branch**.
5. Turn on **Primary repo** if this is the main one. A project has one primary repo.
6. Press **Add Repo**.

To correct or remove one, press the pencil beside it. Removing a repo here does not touch the repository itself.

![The Repos tab](shot:projects-repos-tab)

### Record the stack {#projects-stack needs="projects.list edit"}

1. Open the project and press **Stack**, then **Edit Stack**.
2. Press each technology the project uses. The chosen ones are filled in.
3. Press **Save**.

If a technology is missing, ask an administrator to add it to the Tech Stack table.

## Linked Projects {#projects-links screen=projects.list}

A link says how two projects are related: one extends, replaces or was migrated from the other. It shows on both of them.

![The Links tab](shot:projects-links-tab)

### Link two projects {#projects-add-link needs="projects.list edit"}

Only an administrator or one of the project's leads can do this.

1. Open the project and press **Links**, then **Add Link**.
2. Choose how it is related in **This Project**: **Replaces**, **Extends** or **Was migrated from**.
3. Choose the other one in **Project**. Legacy stubs are in the list too.
4. Add **Notes** if they help, and press **Add Link**.

To remove a link, press the bin beside it. Neither project changes.

```shot projects-list-page
open: #projects
as: lead1
crop: #app-main
marks:
  1: css input[name="q"] | Search by name
  2: button "New Project" | Add a project
```

```shot projects-new-form
open: #projects
as: lead1
do:
  - click: button "New Project"
  - fill: css input[name="name"] = Fuel Card Portal
  - fill: css input[name="taskPrefix"] = FCP
crop: modal
marks:
  1: css input[name="name"] | The project's name
  2: css input[name="taskPrefix"] | The start of its tasks' keys
  3: button "Add Project" | Saves it
```

```shot projects-record-overview
open: #projects/1/overview
as: lead1
crop: #app-main
```

```shot projects-members-tab
open: #projects/1/members
as: lead1
crop: #app-main
marks:
  1: button "Add Member" | Add a person
  2: button "Make Demo Developer One a lead" | Change their role
  3: button "Remove Demo Developer One" | Remove them
```

```shot projects-repos-tab
open: #projects/1/repos
as: lead1
crop: #app-main
marks:
  1: button "Add Repo" | Add a repository
  2: button "Edit repo Web app" | Correct or remove it
```

```shot projects-links-tab
open: #projects/1/links
as: lead1
crop: #app-main
marks:
  1: button "Add Link" | Link another project
```
