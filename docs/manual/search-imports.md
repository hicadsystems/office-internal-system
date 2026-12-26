---
title: Search and Imports
summary: What the search finds, and how records are loaded from Excel.
order: 110
module: imports
---

## What the Search Finds {#search-imports-search}

The search at the top finds a record from whatever part of it you know. [Searching](#getting-started-search) says how to open it.

![Finding what runs on a server](shot:search-imports-server)

| You know | Type | You get |
| --- | --- | --- |
| {needs="projects.list view"} A project | Part of its name, or its task key prefix | The project's record |
| {needs="projects.clients view"} A client | Part of its name | The client, with its contacts |
| {needs="hosting.servers view"} A server | Its name, or its IP address | The server, and what runs on it |
| {needs="projects.list view"} A web address | Part of the address | The project that runs there |
| {needs="hosting.domains view"} A domain | Part of its name | The domain, with its expiry |
| {needs="projects.list view"} A repository | Part of its address | The project's repos |
| {needs="tasks.list view"} A task | Its key, or part of its title | The task |

It gives at most 5 of each kind, so type a little more when the one you want is missing. It finds only what you may open, and it never finds anything in the vault.

## Imports {#search-imports-from-excel screen=imports.clients}

[Imports](#admin/imports) loads clients, projects and servers from Excel. Every row is checked before anything is saved.

![The Imports page](shot:search-imports-page)

Import the clients first, because a project needs its client.

### Import a file {#search-imports-file}

1. Open [Imports](#admin/imports) and choose **Clients**, **Projects** or **Servers**.
2. Press **Download Template**. **Template Columns** says what each column holds and which are required.
3. Fill it in, one record to a row. Do not rename the columns.
4. Press **Choose File** and pick your file, of 5 MB at most. Nothing is saved yet.
5. Read **Problem Rows**. Each says its row, its field and what is wrong.
6. If there are problems, press **Download** for those rows, or fix your file and press **Choose Another File**.
7. Press the **Import** button under the rows, and **Import** again in the message. All the ready rows are saved together, or none.
8. Press the button that opens the list, and look at a few records.

A client, status, type or lead must already be in the system, written as it is there. The import never guesses.

You can import the same file again after you fix it. The records already loaded show as problems and are not added twice.

> **Important:** Never put a password in these files. Use [Import Passwords](#vault-import) for those.

```shot search-imports-server
open: #dashboard
as: dev1
do:
  - desktop press: Control+k
  - phone click: button "Search"
  - fill: role combobox "Search" = vps-lagos-01
  - wait: css #palette-results [role=option]
crop: modal
marks:
  1: role combobox "Search" | A server's name
  2: css #palette-results [role=option] | The server, and what runs on it
sources:
  - public/js/shell/search-palette.js
```

```shot search-imports-page
open: #admin/imports
as: admin
crop: #app-main
marks:
  1: css [data-import-type="projects"] | What you are loading
  2: button "Download Template" | An empty Excel file
  3: button "Choose File" | Your file
```
