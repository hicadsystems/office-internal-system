# Documentation

Where to find what, for the people who build and run the Office Internal System.

## New here? Read in this order

1. [Developer overview](development/README.md): what the system is and where things are.
2. [Local setup](development/setup.md): get it running on your machine.
3. [Architecture](development/architecture.md): how a request travels, and where the sensitive parts sit.
4. [Creating and Maintaining Modules](development/modules.md): build a feature from the database to the screen.
5. [Troubleshooting](runbooks/incident-troubleshooting.md): when something breaks.

## Building it

- [Developer overview](development/README.md)
- [Local setup](development/setup.md)
- [Architecture](development/architecture.md)
- [Creating and Maintaining Modules](development/modules.md)
- [Database and migrations](development/database.md)
- [Frontend](development/frontend.md)
- [Testing](development/testing.md)
- [Coding conventions](../CONVENTIONS.md): the binding rules

## Running it

- [All the runbooks](runbooks/README.md)
- [Troubleshooting](runbooks/incident-troubleshooting.md)
- [Deploying and rolling back](runbooks/deployment.md)
- [Backups and restoring them](runbooks/database-recovery.md)
- [The restore drill](runbooks/restore-drill.md)
- [Key custody](runbooks/key-custody.md)
- [What the host allows](runbooks/hosting.md)
- [Moving to a VPS](runbooks/vps-migration.md)

## Using it

- The user guide is in the app: the account menu, **User Guide**, or `Ctrl+H`. [How to write its chapters](manual/README.md)

## The project

- [What the system does, and how to start it](../README.md)
- [The plan](PLAN.md) and [the work packages](waves/README.md)
- [The approved design](design/README.md) and its [components](design/components.md)
- `reports/`: one note for each package

The technical guide and the runbooks are also one book, as a Word file and a PDF: [Technical Handbook](handbook/README.md). `npm run docs:book` rebuilds it.
