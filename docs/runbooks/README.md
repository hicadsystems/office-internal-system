# Runbooks

For whoever looks after the running system.

| Runbook | Use it when |
|---|---|
| [Troubleshooting](incident-troubleshooting.md) | Something is wrong. Start here: it is organised by what you see |
| [Deploying and rolling back](deployment.md) | The first install, a new release, or going back to the last one |
| [Backups and restoring them](database-recovery.md) | Setting up the nightly backup, copying backups off the server, bringing the system back |
| [The restore drill](restore-drill.md) | Proving that a backup and the key bring the system back, before real data and every quarter |
| [Key custody](key-custody.md) | Who holds the offline copies of the keys, and what to do when one is lost |
| [What the host allows](hosting.md) | Recording what the shared account can do |
| [Moving to a VPS](vps-migration.md) | Leaving the shared account |

## Rules that always apply

1. **Take a backup first**: `npm run cron:backup`, before any release and before touching the database by hand.
2. **Never run `npm run migrate:fresh` outside a development machine.** It drops everything.
3. **Never edit or delete a migration that has run**, and never edit the `migrations` or `audit_trail` tables.
4. **Never put a key, a password or a code** in a chat, a ticket, an e-mail, a report or the repository.
5. **Keep the vault key and the backups apart**, always.
6. Write down what you saw and what you did, with the time.
