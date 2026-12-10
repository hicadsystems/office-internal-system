# Wave 3: the vault

Two packages in a row: WP6 builds the vault, WP7 the operations around it (bringing the current passwords in, the
restore drill, the move to a VPS). WP6 can run at the same time as WP5.

Read `docs/waves/README.md` first: its rules, checks and report note are binding. The demo is frozen and the rules are
strict (owner, 10/12/2026): a rule change or a feature the demo does not show goes in the commit (`Rule change:`) and in
the report's "Rule changes" and "Not in the demo" sections.

Common to both:
- **Lists are 10 rows a page** (owner, 10/12/2026), from the shared constant; exports are not paged. **People are drawn
  with the shared avatar component** (WP1), photo when there is one, initials otherwise (grants, the offboarding
  person, who rotated or revealed). A project's logo is its avatar wherever the vault shows a project.
- **This is the highest-risk module.** `CONVENTIONS.md`, *The vault*, binds every line: one key provider, one access
  function, reveal only by its own route, nothing in logs, lists, URLs, browser storage or the audit trail.
- **No real secret** is used anywhere in this wave: not in tests, demo data, screenshots or the report. Demo secrets are
  invented values made by a script with a development key.
- The plan's interim policy question (which credentials go in while the system is on shared hosting) is the owner's
  to answer; the vault is built for all of them either way.

---

## WP6 `vault`: the vault

- **Branch:** `vault` · **Needs merged first:** WP4, D2
- **AI session:** Opus 5.5, effort high · **Size:** L · **Migration block:** `06` · **Seed:** `006_vault.sql`

### Read first
- `docs/PLAN.md`: sections 1 (shared cPanel), 2 (building the vault so it can move) and 7 (the vault), in full.
- `CONVENTIONS.md`: *The vault*, *Sign-in and 2FA* (re-authentication), *API*, *Frontend* (secrets on screen).
- D2's demo (every vault page) and `docs/reports/D2.md`; D3's `offboarding-checklist` template; `docs/reports/WP1.md`
  (re-authentication) and `docs/reports/WP3.md` (how membership is read).

### Build (as the demo shows)
1. **Tables**: `secrets` (scope type `project`, `environment`, `server` or `company`, scope id, secret type, label,
   `key_version`, `iv`, `auth_tag`, `ciphertext`, `last_rotated_at`, `wiped_at`) and `secret_grants` (a secret or an
   environment, user, granted by, expires at, revoked at). The payload (the template's fields and the notes) is one
   JSON object, encrypted as one.
2. **Templates in code** (`vault.templates.js`): VPS, cPanel, Database, Generic, each with its fields, which are
   required, and which are passwords. A new type is a code change, never a lookup row.
3. **One access function** (`vault.access.js`): `canSee(user, secret)` and `canReveal(user, secret)` implementing the
   table in `CONVENTIONS.md` (administrator; lead; member without production; server secrets; grants that have not
   expired or been revoked; company secrets for administrators). Every route and the offboarding report go through
   it. Unit-test every row of the table.
4. **Screens** (`vault.secrets`, view, add, edit, delete; `vault.company`, administrators; `vault.offboarding`,
   administrators): the Secrets tab on a project, an environment and a server; Company Secrets; Add and Edit by
   template; the masked list (label, type, scope, last rotated: never a value), **10 a page**; the grants list and the
   offboarding report's secrets list are 10 a page too.
5. **Reveal**: `POST /api/vault/secrets/:id/reveal` needs `canReveal`, a re-authentication younger than
   `vault.reauth_minutes`, and is limited to `vault.reveals_per_hour` per person (`express-rate-limit` keyed by
   user). It is audited as `REVEAL` (who, which secret, when; never the value) and answered with `Cache-Control:
   no-store`. The value shows in the secret's dialog with Copy, and closing the dialog forgets it.
6. **Edit and rotate**: an edit re-encrypts the whole payload with the current key version; changing a password field
   sets `last_rotated_at`; Mark Rotated sets it without a change.
7. **Wipe**: Delete sets the payload columns to `NULL` and `wiped_at`, after a confirmation saying the value cannot
   be recovered; audited as `WIPE`.
8. **Grants**: an administrator or the project's lead grants a member production access to one secret or one
   environment, with an optional expiry; Revoke. Audited as `GRANT` and `REVOKE`.
9. **Offboarding report**: pick a person; every secret they revealed (from the audit trail's `REVEAL` rows), with the
   last reveal and whether it was rotated since; Export (Excel) and Print (`offboarding-checklist`) as a checklist,
   by label and scope only: **never a value**.
10. **Key rotation**: `scripts/vault/rotate-key.js` re-encrypts every secret (and every TOTP secret) to the key
    provider's new current version, in batches, each batch in a transaction, audited as `ROTATE` by `SYSTEM`; it
    can be run again after a failure and finishes the rest. Test it on a fresh database with demo secrets.
11. **Keeping secrets out of everything else**: the audit drop list covers the payload columns; no request log or
    error carries a body from a vault route; the CSP allows no inline script; screens use `textContent` only.
12. Seeds: `006_vault.sql` (grants to Developer: `vault.secrets` view, add, edit; the settings); demo secrets come
    from `scripts/vault/seed-demo.js` (development only, invented values) on the demo projects, environments and
    servers, including a production secret, a grant and an expired grant.
13. `README.md` and `CONVENTIONS.md`: what was built.

### Check
`tests/e2e/vault-walkthrough.js` (within 5 minutes): the access table through the API for `admin`, `lead1`, `dev1`
and `dev2` (including production refused to a member, allowed with a grant and refused again once it expires); reveal
refused without re-authentication and over the hourly limit; wipe; rotation; the offboarding report and its printout
opening with pages. **Assert that no demo secret's plaintext appears in any list response, export, printout, audit
row, log line or error.** Every existing walkthrough still passes. Look at every vault page at 1440 and 390 px, light
and dark.

### Report
`docs/reports/WP6.md`, then tell the owner. List anything in section 7 of the plan you could not do.

---

## WP7 `vault-ops`: bringing passwords in, the restore drill and the move

- **Branch:** `vault-ops` · **Needs merged first:** WP6
- **AI session:** Sonnet 5.5, effort high · **Size:** M · **Migration block:** `07` (if any) · **Seed:** none

### Read first
- `docs/PLAN.md`: section 2 (restore drill, migration runbook), section 7 (the one-time import), section 10 (key
  custodians, interim vault policy).
- `docs/reports/WP6.md`, `docs/runbooks/hosting.md`, `docs/runbooks/database-recovery.md`.
- **D5's demo** (`docs/design/README.md`, *The gaps closed (D5)*): **Vault → Import Passwords** (template, column
  mapping, a masked preview, the closing checklist) and **Vault → Restore Drill and Keys** (the drill history, Record
  Drill, the warning at `vault.drill_days`, the key custodians as names and dates). Never a secret value on them.

### Build
1. **One-time password import** (`imports.secrets`, administrators; the review's problem rows and the drill history are
   **10 a page**): an Excel template per secret type (scope by
   project, environment, server name or Company), Review (problem rows listed by row and field, never showing a
   value), Import (one transaction; each secret audited). The file is read in memory or deleted the moment it is
   read; it is never kept in `storage/`. The screen ends with a reminder: change these passwords, then delete the old
   spreadsheet and chat messages.
2. **Restore drill** (`docs/runbooks/restore-drill.md` and `scripts/vault/restore-drill.js`): restore an encrypted
   backup and the key onto a clean environment, then reveal a canary secret made for the drill and confirm it reads
   correctly, **and confirm that a restored profile photo and a restored project logo display** (the backup holds
   `storage/photos/` and `storage/logos/`; owner, 10/12/2026). The key and `.env` are never in the backup, as before. Run it once before the vault holds real data, and write the date in the runbook; it is repeated every
   quarter (the daily job reminds the administrators).
3. **Key custody** (`docs/runbooks/key-custody.md`): where the offline copies of the key are kept, by two
   administrators (named by the owner), how a copy is checked, what to do if one is lost.
4. **The VPS migration runbook** (`docs/runbooks/vps-migration.md`): move the database and the code; make a new master
   key on the new host and run the rotation script; then change the most sensitive credentials that were in the vault
   on shared hosting, because the old host could read the key; restrict the audit table at database level.
5. `README.md`: the runbooks, linked.

### Check
`tests/e2e/vault-import-walkthrough.js` (within 5 minutes): an import with good and bad rows, nothing left in
`storage/`, audit rows without values; the restore drill script run on the test machine against a backup made by
WP2's script, checking the canary secret, a photo and a logo.

### Report
`docs/reports/WP7.md`, then tell the owner, with the date of the first restore drill.
