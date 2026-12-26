---
title: Hosting
summary: Servers, where each project runs, its deployments, and domains and their renewals.
order: 80
module: servers
---

## Servers {#hosting-servers screen=hosting.servers}

[Servers](#servers) lists the machines and hosting accounts our projects run on, what runs on each and when it renews.

![The Servers list](shot:hosting-servers-list)

The renewal date is green with more than 30 days left, amber within 30 days, and red within 7 days or once it has passed.

### See what runs on a server {#hosting-server-open}

1. Open [Servers](#servers) and press the server.
2. Read **What Runs Here**. Each line is a project, its address and its last deployment. ![A server's record](shot:hosting-server-record)
3. Press a project's name to go to its environments.

**Print** makes a one-page sheet of the server. It never holds a password.

### Add a server {#hosting-server-add needs="hosting.servers add"}

1. Open [Servers](#servers) and press **New Server**.
2. Fill in **Name** and **IP or Panel URL**, and choose the **Provider**. An administrator adds a missing one in [Server Providers](#tables/server-providers).
3. Add the **Operating System**, the **Renewal Date** and **Notes** if you have them.
4. Press **Add Server**. Its record opens.
5. Add its passwords under **Secrets** on the record, as [Add a secret](#vault-add) says.

> **Important:** Never type a password in **Notes**. Passwords belong in the vault.

### Correct or delete a server {#hosting-server-edit needs="hosting.servers edit"}

1. Open the server and press **Edit**.
2. Change what is wrong and press **Save**.
3. {needs="hosting.servers delete"} To delete it, press **Delete** at the bottom instead.

A server that any environment names, even an old one, cannot be deleted. The message says what still names it.

## A Project's Environments {#hosting-environments screen=projects.list}

An environment is one place a project runs: live, staging or development. It has an address, a server and a history of deployments.

![The Environments and Deployments tab](shot:hosting-environments-tab)

### Log a deployment {#hosting-log-deployment}

Log every deployment, so anyone can see what is live. Any member of the project can do it.

1. Open the project and press **Environments and Deployments**.
2. Press **Log Deployment** on the environment you deployed to.
3. Type the version or the commit in **Commit or Version**.
4. Check **Deployed At** and choose the **Status**: **Succeeded**, **Failed** or **Rolled Back**. ![The Log Deployment form](shot:hosting-log-form)
5. Write in **Notes** what changed or what went wrong.
6. Press **Log Deployment**.

A logged deployment cannot be changed or deleted. If you made a mistake, log another one that puts it right.

### Add an environment {#hosting-environment-add}

Only an administrator or one of the project's leads can add or change an environment.

1. Open the project's **Environments and Deployments** and press **Add Environment**.
2. Choose the **Type** and the **Server**. If the server is not in the list, an administrator adds it first.
3. Paste the full address in **URL**.
4. Press **Add Environment**, then log its first deployment.

### Retire an environment {#hosting-environment-retire}

1. Press the pencil on the environment.
2. Set **Lifecycle** to **Decommissioned** and press **Save**.
3. Read the message and press **Decommission**.

It stays on record with its history, but takes no more deployments. Set it back to **Active** if it returns.

## Domains {#hosting-domains screen=hosting.domains}

[Domains](#domains) lists every domain name, soonest to expire first, with the SSL certificates that are renewed by hand. A certificate that renews itself shows **Automatic**.

![The Domains list](shot:hosting-domains-list)

The system e-mails the administrators and the leads of the projects involved 30 days and 7 days before a domain, a certificate or a server is due.

### See what is due {#hosting-domains-due}

1. Open [Domains](#domains).
2. Choose **Within 7 days**, **Within 30 days** or **Expired** in the **Expires** filter. On a phone, press **Filter** first.
3. Press a domain to see its registrar, dates and the environments it serves.

**Renewals Report** prints what is due: the domains, the certificates and the servers together.

### Mark a domain renewed {#hosting-domain-renew needs="hosting.domains edit"}

Renew it at the registrar first. This only records it.

1. Press the domain, then **Mark Renewed**. ![A domain](shot:hosting-domain-dialog)
2. Check the new date in the message. It is a year after the old one.
3. Press **Mark Renewed**.

If the new date is not a year on, press **Edit** and enter it. Do the same for a certificate, in **SSL Expiry**.

### Add a domain {#hosting-domain-add needs="hosting.domains add"}

1. Open [Domains](#domains) and press **New Domain**.
2. Type the **Domain**, such as example.com, and its **Domain Expiry**, and choose its **Registrar**. An administrator adds a missing one in [Registrars](#tables/registrars).
3. Turn on **Renews automatically** if the registrar renews it.
4. Enter an **SSL Expiry** only if someone renews the certificate by hand.
5. Press each environment it serves under **Linked Environments**.
6. Press **Add Domain**.

### Delete a domain {#hosting-domain-delete needs="hosting.domains delete"}

1. Press the domain, then **Delete** at the bottom.
2. Read the message and press **Delete**. Only our record goes. The domain at the registrar is not touched, and no more reminders are sent.

```shot hosting-servers-list
open: #servers
as: admin
crop: #app-main
marks:
  1: css input[name="q"] | Search by name, provider or IP address
  2: button "Renewals Report" | What is due, on paper
  3: button "New Server" | Add a server
```

```shot hosting-server-record
open: #servers/2
as: admin
crop: #app-main
marks:
  1: css [data-runs] li | A project that runs here
```

```shot hosting-environments-tab
open: #projects/1/environments
as: lead1
crop: #app-main
marks:
  1: button "Add Environment" | Add a place it runs
  2: button "Edit the environment fleet.lagoon.example" | Correct or retire it
```

```shot hosting-log-form
open: #projects/1/environments
as: dev1
do:
  - click: button "Log Deployment"
  - fill: css input[name="version"] = v2.15.0
crop: modal
marks:
  1: css input[name="version"] | The version or the commit
  2: button "Log Deployment" | Adds it to the history
```

```shot hosting-domains-list
open: #domains
as: admin
crop: #app-main
marks:
  1: button "New Domain" | Add a domain
```

```shot hosting-domain-dialog
open: #domains?open=3
as: admin
do:
  - wait: button "Mark Renewed"
crop: modal
marks:
  1: button "Mark Renewed" | Moves the expiry a year on
```
