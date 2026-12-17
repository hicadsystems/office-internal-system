# Key custody

Who holds the offline copies of the keys that bring the system back, where they keep them, how a copy is checked and
what to do when one is lost (plan, sections 2, 7 and 10; WP7). The page that records it is **Vault > Restore Drill and
Keys** (names and dates only).

Never put a key, a passphrase or a password in the repository, a chat, an e-mail, a ticket, a drill's notes or a report.
This runbook says where the copies are, never what they hold.

## What is kept, and why

| Key | What it opens | Without it |
|---|---|---|
| **The vault key file** (`VAULT_KEY_FILE`, written by `npm run vault:keygen`; every key version in one file) | every secret in the vault and every person's 2FA secret | every secret is lost for good, and everyone's 2FA must be reset. Nothing else in the system needs it |
| **`BACKUP_KEY`** (64 hexadecimal characters, in the app's variables) | the nightly backup files | no backup can be opened |

The two are kept **apart from the backups**: a backup file alone opens nothing, and a stolen backup without the vault key
shows no secret (`database-recovery.md`, *Two keys, kept apart*).

## The custodians

**Two administrators, named by the owner**, each hold **one complete copy** (copy A and copy B) of both keys. Two people,
so one absence, one lost drive or one departure never leaves the company without the keys; never the same person for
both copies.

| Copy | Custodian | Holds it since |
|---|---|---|
| A | _not yet named by the owner (17/12/2026)_ | |
| B | _not yet named by the owner_ | |

The owner names them (plan, section 10, still open). Once named, an administrator records each on **Vault > Restore
Drill and Keys**: **Name Custodian** (the copy, the administrator, the day they took it), or **Change** on a copy's row
when it changes hands. On a first install, before anyone can sign in, the same can be done on the server:

```bash
npm run vault:custodian -- --copy A --user <their username> --since <dd/mm/yyyy>
```

A custodian must be an active administrator, and the two copies are held by two different people. Naming someone else
for a copy replaces its holder, and the new holder's last check starts again at Never (audited). When a custodian is
deactivated in Users, or no longer an administrator, their row warns until a new holder is named. Fill in the table
above at the same time.

## Where a copy is kept

- On an **encrypted USB drive** (a hardware-encrypted drive, or a VeraCrypt or BitLocker To Go container on an ordinary
  one) that holds nothing else: the key file as it is, and `BACKUP_KEY` in a text file beside it.
- The drive's passphrase is the custodian's alone, long, and never written next to the drive.
- The drive is kept **locked away** (a safe or a locked drawer), at the custodian's own place, so copy A and copy B are
  never in the same building.
- **Never** in a cloud drive, an e-mail, a chat, a shared password manager, a phone's photos, the repository, the live
  server's other folders, or next to a backup file.

## Making a copy

A copy is made when the keys are first made (`deployment.md`, first install, steps 5 and 7), **after every key
rotation** (`node scripts/vault/rotate-key.js --new-key` writes a new version into the key file, so both copies are
stale until renewed), after a new `BACKUP_KEY`, and when a new custodian is named.

1. On the server, note the key file's fingerprint: `sha256sum <VAULT_KEY_FILE>` (a fingerprint is not the key; it is
   only for comparing).
2. Copy the file **straight onto the custodian's encrypted drive**: over SSH (`scp`), or with cPanel's File Manager
   downloading directly to the drive. Not by e-mail or chat, not through a shared folder, and delete any download that
   lands elsewhere at once.
3. Copy `BACKUP_KEY` from the app's variables into the text file on the drive by hand, in front of the custodian.
4. On the drive, `sha256sum` the copied key file: the fingerprint must match step 1.
5. On the page, **Record a Check** for that copy with today's date. When the copy changes hands, **Change** the holder
   first (above).

## Checking a copy

**At every restore drill** (`restore-drill.md`), one copy is used to run it, alternating A and B: a drill that reads the
canary with a copy proves that copy works. Record the drill, then **Record a Check** on that copy's row.

Between drills, the custodian can check without a drill: open the drive, `sha256sum` the key file, and compare with the
fingerprint an administrator reads on the server. If they differ, the copy is stale (a rotation was not copied): renew
it (*Making a copy*). Record the check on the page.

A copy whose last check is older than two drills should be checked, or renewed, at once.

## When a copy is lost

| What happened | What to do |
|---|---|
| **The drive failed, or was destroyed** (nobody else can have it) | make a new copy from the server (*Making a copy*) and record a check. Nothing else changes |
| **The drive is missing and may be found by someone** (lost bag, theft, a burglary) | treat both keys as exposed. Rotate the vault key: `node scripts/vault/rotate-key.js --new-key`; when it reports nothing left on the old versions, remove those versions from the key file. Make a new `BACKUP_KEY` and restart the app. Renew **both** copies. Delete the backups made with the old `BACKUP_KEY` once a new backup has been made and checked, and any off-server copies of them. If an old backup file may be in the same hands, change the most sensitive credentials in the vault as well (the offboarding report's list is a good order) |
| **A custodian leaves the company** | before they go, their drive is wiped in front of the other administrator, or handed over sealed. The owner names a new custodian (**Change** on the copy's row); make them a copy and record a check. If there is any doubt the copy was kept as described, treat it as exposed (the row above) |
| **The server's key file is lost** (a host failure, a bad deployment) | put the newest custodian copy back where `VAULT_KEY_FILE` points (permissions `600`, owner only), restart the app, and check with `npm run check:host` and by revealing the canary. Then check the other copy matches |
| **Every copy and the server's key are lost** | every secret in the vault is gone; the rest of the system is not. Wipe each secret, put the credentials back in by hand (changing them as you go), reset everyone's 2FA, and make a new key with `npm run vault:keygen` and new copies |

Write what happened, and when, in the drill history's notes or the incident note: names and dates only.
