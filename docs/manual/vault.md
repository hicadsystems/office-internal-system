---
title: Vault
summary: Keep passwords and keys safe, reveal one when you need it, and decide who reaches production.
order: 90
module: vault
---

The vault holds the passwords and keys our projects need. Each is called a secret. It is encrypted when it is saved, stays hidden until someone reveals it, and every reveal is recorded with a name and a time.

> **Important:** Never keep a password in a chat, a spreadsheet, a task, a note or a label. Put it in the vault and tell people where it is.

## The Vault {#vault-secrets screen=vault.secrets}

[Vault](#vault) lists the secrets of every project, environment and server. You open the ones you reach. The rest show **Not allowed**: you can see that they exist, never what they hold.

![The vault as a developer sees it](shot:vault-list)

| You are | You reach |
| --- | --- |
| A member of a project | Its own secrets, and those of its staging and development environments. Production only with a grant. |
| A lead of a project | All of its secrets, production included, and those of the servers it runs on. |
| An administrator | Every secret. |

### Find a secret {#vault-find}

1. Open [Vault](#vault).
2. Type part of its label in **Search secrets by label**, or choose a **Scope**, **Type** or **Project**. On a phone, press **Filter** for those three.
3. Press the secret to open it. Its values show as dots.

If it shows **Not allowed** and you need it, ask the project's lead for a grant.

### Reveal a secret {#vault-reveal}

1. Open the secret and press **Reveal**.
2. If **Confirm It Is You** opens, type your password, or choose **2FA Code** and type the code from your authenticator app. ![Confirming who you are](shot:vault-confirm)
3. Press **Confirm and Reveal**. The values show.
4. Press **Copy** beside the one you need. You do not have to read it out or type it.
5. Press **Hide**, or close the secret.

The system asks who you are again after 15 minutes. You can reveal 30 secrets in an hour. The company may set different numbers.

> **Tip:** Reveal only what you need. If you leave the company, every password you revealed is changed.

### Add a secret {#vault-add needs="vault.secrets add"}

A secret is added where it belongs, not on the Vault page.

1. For a project or one of its environments, open the project and press **Secrets**. For a server, open the server and find **Secrets**.
2. Press **Add Secret** on the right card. If there is no button there, a lead or an administrator adds it for you.
3. Choose the template that fits. ![Adding a secret](shot:vault-add-form)
4. Type a **Label** that says what it is for. Everyone can read the label, so never put the password in it.
5. Fill in the values.
6. Press **Add Secret**. It is encrypted at once.

| Template | What it holds |
| --- | --- |
| **VPS** | A server's IP address, SSH port, user and password. |
| **cPanel** | A hosting panel's address, user and password. |
| **Database** | A database's host, port, name, user and password. |
| **Generic** | Anything else, as pairs of a key and a value, such as API_KEY and its key. Press **Add a Pair** for more. |

### Change a password that is in the vault {#vault-rotate needs="vault.secrets edit"}

Changing a password in use is called rotating it. After 180 days without a change, its date turns amber.

1. Change the password where it is used first, such as on the database server.
2. Open the secret here and press **Edit**.
3. Type the new password. A field you leave empty keeps its old value.
4. Press **Save**. **Rotated** shows today's date.

If the new value was saved here some other way, press **Mark Rotated** to set the date alone.

### Wipe a secret {#vault-wipe needs="vault.secrets delete"}

1. Open the secret and press **Wipe** at the bottom.
2. Read the message and press **Wipe**.

> **Important:** Nobody can bring a wiped value back. The label stays in the list, crossed out, so the record is complete.

## A Project's Secrets {#vault-project-secrets screen=vault.secrets}

A project's **Secrets** tab has a card for the project itself, a card for each environment, and **Production Grants**.

![A project's Secrets tab](shot:vault-project-tab)

### Production Grants {#vault-grants}

A grant lets a member reach a production secret, or all the secrets of one production environment. It ends on its last day, when someone revokes it, or when the person leaves the project.

Only an administrator or one of the project's leads can give or revoke one.

### Grant production access {#vault-grant-access}

1. Open the project's **Secrets** and find **Production Grants**.
2. Press **Grant Access**.
3. Choose the **Member**. Only members of the project are offered.
4. Choose what they reach in **Access To**. Pick a single secret when that is enough. ![Granting production access](shot:vault-grant-form)
5. Enter the last day in **Expires On**. Leave it empty only if the work has no end.
6. Press **Grant Access**.

### Revoke a grant {#vault-revoke}

1. Press **Revoke** beside the grant.
2. Read the message and press **Revoke**. It ends now.

If the person revealed the password, change it.

## Company Secrets {#vault-company screen=vault.company}

[Company Secrets](#vault/company) holds the accounts that belong to no project, such as the domain registrar, the cloud account and the app stores. Only administrators see that they exist.

![Company Secrets](shot:vault-company-page)

### Add a company secret {#vault-company-add needs="vault.company add"}

1. Open [Company Secrets](#vault/company) and press **Add Secret**.
2. Go on as [Add a secret](#vault-add) says, from choosing the template.

## The Offboarding Report {#vault-offboarding screen=vault.offboarding}

When someone leaves, change every password they saw. This report lists them.

![The Offboarding Report](shot:vault-offboarding-page)

### When someone leaves {#vault-offboard}

1. Deactivate their account first, in [Manage Users](#admin/users).
2. Open [Offboarding Report](#vault/offboarding), choose the **Person** and press **Show**.
3. Press **Print** for a checklist with a box to tick, or **Export** for Excel.
4. Change each password marked **No: change it** where it is used, then save the new one in the vault.
5. Open the report again. When every line says **Yes** and a date, you have finished.

If the page says **Nothing to Change**, the person revealed no secret.

The report names the secrets and where they belong. It never holds a value.

## Import Passwords {#vault-import screen=imports.secrets}

[Import Passwords](#vault/import) moves the passwords you keep in a spreadsheet into the vault, once.

![Import Passwords](shot:vault-import-page)

### Move a spreadsheet into the vault {#vault-import-file}

1. Choose the template the passwords fit: **VPS**, **cPanel**, **Database** or **Generic**. One file holds one kind.
2. Press **Download Template** and copy your rows into it, or use your own Excel file.
3. In **Scope**, write where each belongs: a server's name, a project's name, a project and environment such as "Fleet Tracker · Live", or Company.
4. Press **Choose File** and pick the file, of 5 MB at most.
5. On **Map the Columns**, say what each column holds. Those with matching names are chosen for you. Press **Preview**.
6. Read the preview. The values are masked. Each problem names its row and field.
7. Press the **Import** button, and **Import** again in the message. The rows with problems are left out.
8. Work through the **Closing Checklist**: change each password, delete the spreadsheet everywhere, and delete the chats and e-mails that carried it.

> **Important:** Finish the checklist before you leave the page. Its ticks are not kept.

To fix the rows that were left out, correct them in the file and import it again. A label that is already in the same place is a problem, so nothing is added twice.

## Restore Drill and Keys {#vault-operations screen=vault.operations}

A backup is only proved by restoring it. [Restore Drill and Keys](#vault/operations) records each time that was done, and who holds the two offline copies of the vault's master key.

![Restore Drill and Keys](shot:vault-operations-page)

### Record a restore drill {#vault-drill needs="vault.operations add"}

The runbook `docs/runbooks/restore-drill.md` says how to do the drill. When it is done:

1. Press **Record Drill**.
2. Enter the **Date** and who it was **Done By**.
3. Choose the **Result** honestly: **Passed**, **Partly** or **Failed**. ![Recording a drill](shot:vault-drill-form)
4. Write in **Notes** what was restored and what to correct. Never a password or a key.
5. Press **Record Drill**. It cannot be changed afterwards.

A drill is due every 90 days. When one is overdue, this page and the Dashboard say so, and the administrators get an e-mail each Monday.

### Name a key custodian {#vault-custodian needs="vault.operations add"}

Two administrators each hold one copy, A and B, away from the server. Without a copy, a lost server means lost passwords.

1. Press **Name Custodian** under **Key Custodians**. To change one, press the pencil beside them.
2. Choose the **Administrator** and the day they took the copy.
3. Press **Save Custodian**.

When a custodian confirms that their copy is still there and readable, press the calendar button beside them and record the day.

```shot vault-list
open: #vault
as: dev1
crop: #app-main
marks:
  1: css input[name="q"] | Search by label
  2: css [data-secret="Fleet Tracker production mail (SMTP)"] | One you do not reach
  3: css [data-secret="Fleet Tracker staging database"] | One you reach: press it to open it
```

```shot vault-confirm
open: #vault
as: dev1
do:
  - click: css [data-secret="Fleet Tracker staging database"]
  - click: button "Reveal"
  - wait: button "Confirm and Reveal"
crop: modal
marks:
  1: css [role=dialog] input[name="password"] | Your own password
  2: tab "2FA Code" | Or a code from your phone
  3: button "Confirm and Reveal" | Shows the values
```

```shot vault-add-form
open: #projects/1/secrets
as: lead1
do:
  - click: css [data-secrets-card="Project Secrets"] button:has-text("Add Secret")
  - click: css [role=dialog] [data-template="GENERIC"]
  - fill: css [role=dialog] input[name="label"] = SMS gateway account
crop: modal
marks:
  1: css [role=dialog] [data-template="GENERIC"] | The template
  2: css [role=dialog] input[name="label"] | What it is for, never the password
```

```shot vault-project-tab
open: #projects/1/secrets
as: lead1
do:
  - wait: css [data-grants]
crop: #app-main
marks:
  1: css [data-secrets-card="Project Secrets"] button:has-text("Add Secret") | Add one here
```

```shot vault-grant-form
open: #projects/1/secrets
as: lead1
do:
  - click: button "Grant Access"
  - wait: css [role=dialog] input[name="expiresOn"]
  - fill: css [role=dialog] input[name="expiresOn"] = 31/01/2027
crop: modal
marks:
  1: css [role=dialog] input[name="expiresOn"] | The last day it works
```

```shot vault-company-page
open: #vault/company
as: admin
crop: #app-main
marks:
  1: button "Add Secret" | Add an account
```

```shot vault-offboarding-page
open: #vault/offboarding?user=3
as: admin
crop: #app-main
marks:
  1: button "Show" | Shows the chosen person
  2: button "Print" | The checklist
```

```shot vault-import-page
open: #vault/import
as: admin
crop: #app-main
marks:
  1: button "Download Template" | An empty Excel file
  2: button "Choose File" | Your file
```

```shot vault-operations-page
open: #vault/operations
as: admin
crop: #app-main
marks:
  1: css [data-drill-banner] | Whether a drill is due
```

```shot vault-drill-form
open: #vault/operations
as: admin
do:
  - click: button "Record Drill"
  - wait: css [role=dialog] input[name="drilledOn"]
crop: modal
marks:
  1: css [role=dialog] input[name="drilledOn"] | The day it was done
  2: css [role=dialog] textarea[name="notes"] | What was learned
```
