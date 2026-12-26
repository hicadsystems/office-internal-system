---
title: Clients
summary: The companies we build for, their projects and who to talk to there.
order: 30
module: clients
---

## Clients {#clients-page screen=projects.clients}

[Clients](#clients) lists each company with its main contact, how many projects it has and how many are active.

![The Clients list](shot:clients-list)

### Find a client and its contacts {#clients-find}

1. Open [Clients](#clients).
2. Type part of the name in **Search clients**.
3. Press the client's row. Its notes, projects and contacts open.
4. Press an e-mail address to write to a contact, or a project's name to open the project. ![A client](shot:clients-dialog)

{needs="projects.clients edit"} You can add and correct clients. Most people only read this page.

### Add a client {#clients-add needs="projects.clients add"}

A project needs its client, so add the client first.

1. Open [Clients](#clients) and press **New Client** at the top.
2. Type its **Name**. No two clients share a name.
3. Write anything worth remembering in **Notes**.
4. Press **Add Client**.
5. Press the new client's row and add a contact, as the next part says.

> {needs="imports.clients add"} **Tip:** You can add many clients at once from Excel. See [Imports](#search-imports-from-excel).

### Add or correct a contact {#clients-contact needs="projects.clients edit"}

1. Open the client.
2. Press **Add Contact**, or the pencil on a contact to correct it.
3. Fill in **Name**, and **Role**, **E-mail** and **Phone** if you know them.
4. Press **Add Contact**, or **Save**.

The first contact you add is the main contact, shown in the list. To remove a contact, press its pencil and then **Remove**.

### Correct a client {#clients-edit needs="projects.clients edit"}

1. Open the client and press **Edit**.
2. Change the name or the notes and press **Save**.

### Delete a client {#clients-delete needs="projects.clients delete"}

1. Open the client and press **Delete** at the bottom.
2. Read the message and press **Delete**. The client and its contacts are gone for good.

A client with projects cannot be deleted. The message says so.

```shot clients-list
open: #clients
as: admin
crop: #app-main
marks:
  1: css input[name="q"] | Search by name
  2: button "New Client" | Add a client
```

```shot clients-dialog
open: #clients?open=1
as: admin
do:
  - wait: button "Add Contact"
crop: modal
marks:
  1: button "Add Contact" | Add a person to talk to
  2: button "Edit" | Correct the name or the notes
```
