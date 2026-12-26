---
title: Administration
summary: Accounts, roles, the audit trail, the lists other screens pick from, and the settings.
order: 120
module: users
---

These pages are for administrators.

## Manage Users {#administration-users screen=admin.users}

[Manage Users](#admin/users) lists every account with its role, its two-step sign-in (2FA) and its status.

![Manage Users](shot:administration-users-list)

> **Important:** Keep at least two active administrators with 2FA on. If the only one loses their phone, nobody can reset it for them. The page warns you when there are fewer than two.

### Add an account {#administration-user-add needs="admin.users add"}

1. Open [Manage Users](#admin/users) and press **Add Account**.
2. Type a **Username**. It cannot be changed later.
3. Type the person's **Full Name** and choose their **Role**. ![The Add Account form](shot:administration-user-form)
4. Type their **E-mail**. Without it they cannot use **Forgot password?** and get no messages.
5. Press **Add Account**. A one-time password shows, once.
6. Copy it and give it to the person yourself. They choose their own at their [first sign-in](#getting-started-first-sign-in).

### Correct an account or its photo {#administration-user-edit needs="admin.users edit"}

1. Press the person's row, then **Edit**.
2. Change their name, role or e-mail.
3. To give them a photo, press the button under **Photo** and pick a picture of 2 MB at most. It takes the place of their initials everywhere.
4. Press **Save**.

People can also change their own photo. See [Add your photo](#getting-started-my-photo).

### Help someone who cannot sign in {#administration-user-help needs="admin.users edit"}

Press the person's row, then the button that fits. Each asks you to confirm.

![An account](shot:administration-user-dialog)

| What happened | Press | What it does |
| --- | --- | --- |
| They forgot their password and get no e-mail | **Reset Password** | Shows a new one-time password, once. They choose their own when they sign in. |
| They lost their phone and their recovery codes | **Reset 2FA** | They set up the authenticator app again when they sign in. |
| They typed a wrong password too many times | **Unlock** | They can try again at once. It shows only while the account is locked. |

The first two sign them out everywhere.

> **Important:** Make sure it really is that person before you press either. Call them, or see them.

### When someone leaves {#administration-user-leaves needs="admin.users edit"}

1. Press their row, then **Deactivate**.
2. Read the message and press **Deactivate**. They are signed out at once and cannot sign in. Their work stays.
3. Change the passwords they saw, as [The Offboarding Report](#vault-offboarding) says.

If they come back, press **Reactivate**. An account is never deleted. You cannot deactivate your own.

## Manage Roles {#administration-roles screen=admin.roles}

A role says which screens a person may open and what they may do there. [Manage Roles](#admin/roles) starts with two: **Administrator**, which may do everything and cannot be changed, and **Developer**.

### Add or change a role {#administration-role-edit needs="admin.roles edit"}

1. Open [Manage Roles](#admin/roles). Press **Add Role**, or the row of the role to change.
2. Type its **Role Name** and a **Description**.
3. For each screen, press what the role may do: **View**, **Add**, **Edit**, **Delete** or **Approve**. The chosen ones are filled in. ![A role's privileges](shot:administration-role-dialog)
4. Press **Save**, or **Add Role**. It applies the next time each person does something. Nobody is signed out.

Without **View**, nothing else on that screen works, so taking it away clears the rest.

Some things do not come from a role. Leading a project, and reaching its passwords, depend on being its lead or its member.

### Delete a role {#administration-role-delete needs="admin.roles delete"}

1. Give everyone who has it another role first, in [Manage Users](#admin/users).
2. Open the role, press **Delete**, and **Delete** again in the message.

## The Audit Trail {#administration-audit screen=admin.audit}

[Audit Trail](#admin/audit) records every sign-in, change and password revealed: who, what, when and from where. Nobody can change it or delete from it, and it never holds a password.

![The Audit Trail](shot:administration-audit-list)

### Find out who changed something {#administration-audit-find}

1. Open [Audit Trail](#admin/audit).
2. Fill in any of **Action**, **Table**, **Performed By**, **Record**, **From** and **To**. A refused sign-in with a name that is no account is found by typing the name in **Record**.
3. Press **Search**.
4. Press an entry to see each field before and after. ![An audit entry](shot:administration-audit-entry)

**Reset** clears the filters. To see who revealed passwords, choose the action **REVEAL**.

> **Tip:** For one project or one task, its **Activity** tab says the same in plain words.

## Static Tables {#administration-tables needs="tables.project-statuses view"}

Static Tables hold the values that other screens offer in their dropdowns. Each table is a tab, and they all work the same way.

![A static table](shot:administration-table-list)

A value with a lock is one the system depends on. You can change its name, colour and order, but not its code or category, and you cannot delete it.

### Change a value {#administration-table-edit}

1. Open the table and press the value, or press the **Add** button for a new one.
2. Fill in the **Name** and the **Code**. The code is in capital letters. ![Changing a value](shot:administration-table-form)
3. Choose a **Colour**.
4. Set its place in the list in **Sort Order**. A new value left empty goes last.
5. Press **Save**. The new name shows everywhere the value is used.

### Take a value out of use {#administration-table-retire}

1. Open the value.
2. Turn off **Active** and press **Save**. The dropdowns stop offering it, and the records that have it keep it.

A value that no record uses can be deleted: press **Delete** in the same place. **Print** makes a list of the whole table.

## Project Statuses {#administration-project-statuses screen=tables.project-statuses}

[Project Statuses](#tables/project-statuses) holds where a project stands, such as **In Progress**. Its **Category** decides what the status does. A status in **Completed** puts a project in Works Done. See [Change a value](#administration-table-edit).

## Project Types {#administration-project-types screen=tables.project-types}

[Project Types](#tables/project-types) holds what a project is, such as a website or a mobile app. See [Change a value](#administration-table-edit).

## Engagement Types {#administration-engagement-types screen=tables.engagement-types}

[Engagement Types](#tables/engagement-types) holds why a client came to us: new work, an improvement, a migration or maintenance. See [Change a value](#administration-table-edit).

## Environment Types {#administration-environment-types screen=tables.environment-types}

[Environment Types](#tables/environment-types) holds the kinds of place a project runs, such as **Live** and **Staging**. **Production** matters: the secrets of a production environment reach only administrators, the project's leads and members with a grant. See [Change a value](#administration-table-edit).

## Deployment Statuses {#administration-deployment-statuses screen=tables.deployment-statuses}

[Deployment Statuses](#tables/deployment-statuses) holds how a deployment ended, such as **Succeeded** or **Failed**. See [Change a value](#administration-table-edit).

## Tech Stack {#administration-tech-stack screen=tables.tech-stack}

[Tech Stack](#tables/tech-stack) holds the technologies a project can be built with. Its **Category** says where it shows on a project's **Stack** tab: Frontend, Backend, Database or Hosting. See [Change a value](#administration-table-edit).

## Task Statuses {#administration-task-statuses screen=tables.task-statuses}

[Task Statuses](#tables/task-statuses) holds the columns of the task board, from left to right. Its **Category** groups the columns. A task in the **Done** category counts as finished everywhere. **Sort Order** sets the order of the columns. See [Change a value](#administration-table-edit).

## Task Types {#administration-task-types screen=tables.task-types}

[Task Types](#tables/task-types) holds the kinds of task: a feature, a bug, a chore or support. See [Change a value](#administration-table-edit).

## Task Priorities {#administration-task-priorities screen=tables.task-priorities}

[Task Priorities](#tables/task-priorities) holds how soon a task matters, from **Urgent** to **Low**. See [Change a value](#administration-table-edit).

## Payment Methods {#administration-payment-methods screen=tables.payment-methods}

[Payment Methods](#tables/payment-methods) holds how a client can pay an invoice. See [Change a value](#administration-table-edit).

## Repo Providers {#administration-repo-providers screen=tables.repo-providers}

[Repo Providers](#tables/repo-providers) holds the places code is kept, such as **GitHub**. A project's **Repos** tab offers them. See [Change a value](#administration-table-edit).

## Server Providers {#administration-server-providers screen=tables.server-providers}

[Server Providers](#tables/server-providers) holds the companies we rent servers from. Add a new one here before you add its first server or import a file that names it. See [Change a value](#administration-table-edit).

## Registrars {#administration-registrars screen=tables.registrars}

[Registrars](#tables/registrars) holds the companies our domains are registered with. Add a new one here before you add its first domain. See [Change a value](#administration-table-edit).

## Settings {#administration-settings screen=admin.settings}

[Settings](#admin/settings) holds the numbers and words the company chooses, grouped by what they are for. Each says what it does.

![Settings](shot:administration-settings-page)

| Group | What you set |
| --- | --- |
| **Sign-in** | How many wrong passwords lock an account, and for how long. |
| **Vault** | How often a reveal asks who you are, how many reveals an hour, and when to warn about old passwords and restore drills. |
| **Hosting** | How long before a renewal the two reminders go out. |
| **Time** | After how many days only an administrator can change a time entry. |
| **Billing** | The currency, VAT, payment terms, invoice numbers, default rate, and the company and bank details printed on invoices. |
| **System** | The company's time zone. |

### Change a setting {#administration-settings-edit needs="admin.settings edit"}

1. Open [Settings](#admin/settings) and press **Edit** on the group.
2. Change the value. ![Changing the sign-in settings](shot:administration-settings-form)
3. Press **Save**.
4. Check the old and new values in the message and press **Change**. It applies at once.

An invoice that is already issued keeps the values it was issued with.

```shot administration-users-list
open: #admin/users
as: admin
crop: #app-main
marks:
  1: css input[name="q"] | Search by name
  2: button "Add Account" | Add a person
```

```shot administration-user-form
open: #admin/users
as: admin
do:
  - click: button "Add Account"
  - fill: css [role=dialog] input[name="username"] = dev3
  - fill: css [role=dialog] input[name="fullName"] = Demo Developer Three
  - fill: css [role=dialog] input[name="email"] = dev3@ois.example
crop: modal
marks:
  1: css [role=dialog] input[name="username"] | The name they sign in with
  2: css [role=dialog] input[name="email"] | Where their codes and messages go
```

```shot administration-user-dialog
open: #admin/users
as: admin
do:
  - click: text "Demo Locked Account"
  - wait: button "Unlock"
crop: modal
marks:
  1: button "Reset 2FA" | For a lost phone
  2: button "Unlock" | Opens a locked account
  3: button "Reset Password" | For a forgotten password
```

```shot administration-role-dialog
open: #admin/roles
as: admin
do:
  - click: text "Developer"
  - wait: css [role=dialog] [data-grid]
crop: modal
marks:
  1: css [role=dialog] input[name="name"] | The role's name
```

```shot administration-audit-list
open: #admin/audit
as: admin
crop: #app-main
marks:
  1: css button[form="audit-filters"] | Applies the filters
```

```shot administration-audit-entry
open: #admin/audit
as: admin
do:
  - click: css #app-main tbody tr, #app-main .desk\:hidden .space-y-2 > button
  - wait: css [role=dialog] dl
crop: modal
```

```shot administration-table-list
open: #tables/project-statuses
as: admin
crop: #app-main
marks:
  1: button "Add Status" | Add a value
```

```shot administration-table-form
open: #tables/project-statuses
as: admin
do:
  - click: text "In QA"
  - wait: css [role=dialog] [data-swatches]
crop: modal
marks:
  1: css [role=dialog] input[name="name"] | What people see
  2: button "Save" | Keeps the change
```

```shot administration-settings-page
open: #admin/settings
as: admin
crop: #app-main
marks:
  1: button "Edit Sign-in settings" | Change this group
```

```shot administration-settings-form
open: #admin/settings
as: admin
do:
  - click: button "Edit Sign-in settings"
  - wait: button "Save"
crop: modal
marks:
  1: css [role=dialog] input[name="auth.lockout_attempts"] | Type the new value
```
