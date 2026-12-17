# WP6 report

- Package: WP6 The vault
- Branch: vault
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 17/12/2026

## Built (against the brief, item by item)

1. **Tables** (migration `20261210_060001_create_vault.sql`): `secrets` (scope type; the scope's id in the one matching
   column, `project_id`, `environment_id` or `server_id`, each with its foreign key, kept by a CHECK; `template`;
   `label`; `key_version`, `iv`, `auth_tag`, `ciphertext`; `last_rotated_at`; `wiped_at`, `wiped_by`) and
   `secret_grants` (a secret or an environment, exactly one; user, granted by, `expires_on`, `revoked_at`, `revoked_by`).
   The payload (`{ fields, pairs, notes }`) is one JSON object, encrypted as one.
2. **Templates in code** (`vault.templates.js`): VPS, cPanel, Database and Generic, with each field's label, whether it
   is required and whether it is a password. `buildPayload` checks what the dialog sent; `revealShape` orders a reveal.
3. **One access function** (`vault.access.js`): `canSee`, `canReveal`, `isListed`, `canAddAt` and `canManageGrants`,
   built from injected lookups (`makeAccess`), so `tests/unit/vault-access.test.js` proves every row of the table without
   a database (12 tests). Every route, list, reveal, grant and the offboarding report goes through it.
4. **Screens**: a project's **Secrets** tab (Project Secrets, one card per environment, Production Grants), a server's
   **Secrets** card, the **Vault** page (the three promises, search, Scope, Type and Project filters), **Company
   Secrets**, and the **Offboarding Report**, each list 10 a page; the masked row (label, template, scope, Production,
   last rotated; "Not allowed" with a lock; a wiped secret struck through); Add and Edit by template (four tiles, Generic
   pairs with Add a Pair); the secret's dialog.
5. **Reveal**: `POST /api/vault/secrets/:id/reveal`: `canReveal`, `requireConfirmed(vault.reauth_minutes)`,
   `express-rate-limit` keyed by the user at `vault.reveals_per_hour` (refused reveals do not count; 429 `REVEAL_LIMIT`),
   audited `REVEAL`, `Cache-Control: no-store` (every vault answer is no-store). The screen calls Confirm It Is You on
   `REAUTH_REQUIRED`, shows the values with **Copy**, **Hide** masks them, closing forgets them.
6. **Edit and rotate**: an edit re-encrypts the whole payload with the current key version; a changed password field
   (or Generic value) sets `last_rotated_at`; **Mark Rotated** sets it without a change.
7. **Wipe**: Delete (with the demo's confirmation) NULLs the four payload columns and sets `wiped_at`; audited `WIPE`.
8. **Grants**: an administrator or the project's lead grants a member one production secret or every secret of one
   production environment, with an optional last day; **Revoke**. Audited `GRANT` and `REVOKE`.
9. **Offboarding report**: pick a person; every secret they revealed (the trail's `REVEAL` rows), with the last reveal
   and whether it was rotated since; **Print** (`offboarding-checklist`, CONFIDENTIAL) and **Export** (Excel). Labels and
   scopes only.
10. **Key rotation**: `node scripts/vault/rotate-key.js --new-key` adds a key version through the key provider
    (`addVersion()`), then re-encrypts every secret and every 2FA secret in batches, each batch a transaction, each row
    audited `ROTATE` by `SYSTEM`; run again, it finishes what is left. The key provider reads the key file again when it
    changes, so the running app reads the new version at once. Tested on a fresh database with the demo secrets.
11. **Keeping secrets out of everything else**: the audit filter already drops the payload columns (`ciphertext`,
    `auth_tag`, `iv`); no route logs a body and the error handler logs only a code and message; screens use
    `textContent` only; a revealed value lives only in the open dialog's variables.
12. **Seeds**: `006_vault.sql` (Developer: `vault.secrets` view, add, edit; the three settings);
    `scripts/vault/seed-demo.js` (invented values, development only), run by `src/db/seeds/demo/006_vault.js`: secrets on
    projects, environments (a production one), servers and the company, one wiped, some long unrotated, a grant and an
    expired grant.
13. **README.md and CONVENTIONS.md**: what was built (*The vault*, "As built (WP6)").

## Decisions taken where the brief and the design were silent

- **Where the scope's id lives**: in the one matching column (`project_id`, `environment_id`, `server_id`) rather than
  one `scope_id`, so every link has its foreign key (CONVENTIONS, *Database*). A CHECK keeps the combination right.
- **The secret type's column is `template`**: the audit filter drops any field named like `secret`, so `secret_type`
  would never reach the trail.
- **`canSee` against "listed"**: D2 shows a "Not allowed" secret's label and scope to everyone who opens the vault, so
  `isListed` (every non-company secret; company secrets to administrators) is separate from `canSee` (the table).
- **Server secrets** reach the leads of projects with an **active** environment on the server (WP4's note).
- **A grant opens nothing to a non-member**: removing a member closes their grants without changing WP3's code.
- **Expiry**: `expires_on` is the last day, included, in the company's time zone (`system.time_zone`).
- **Edit before a reveal**: every field (not only the password) says "Unchanged unless you type a new one", because the
  form cannot show values it has not revealed. After a Reveal, the form starts from the revealed values.
- **Who edits and marks rotated**: whoever reaches the secret and holds the edit privilege (the demo shows Edit and Mark
  Rotated to everyone who can open it). Wipe needs the delete privilege (administrators).
- **The rate limit's counts** are in the app's memory (express-rate-limit's default store, as the brief names it): a
  restart of the app starts them again.
- **The Offboarding Report's default person** is the first inactive account (the demo opens on a leaver), else the first;
  `?user=<id>` picks one (Remove Member uses it).
- **The Vault page's `?filter=rotation`** is built now (with the demo's filter strip) so WP12's tile can link to it.
- **Key rotation adds the key through the key provider** (`addVersion`), so only `key-provider.js` reads or writes the
  key; the provider reloads the key file when it changes.

## Rule changes

**Rule changes: none**

## Not in the demo

- **The Offboarding Report's Export (Excel)**: the demo shows Print only, and D5's exports page says "the vault exports
  nothing". Why it was done anyway: the WP6 brief asks for it; the owner chose to build it (17/12/2026, in the session
  that built this package). It holds labels, scopes and dates only.
- **Values masked until Reveal, non-password fields included**: the demo shows IP, user and host in clear before a
  reveal, and a Generic secret's key names. Why: the brief and CLAUDE.md say the payload (all the template's fields and
  the notes, encrypted as one) leaves the server only through the reveal route. The dialog shows each field's label with
  dots; a Generic secret shows one "Keys and Values" row until revealed.
- **"Unchanged unless you type a new one" on every field of Edit** (the demo shows it on the password fields only), and a
  note under a Generic secret's empty pairs. Why: the same as above.
- **The reveal limit's help line**: "More than this in an hour is refused." (the demo adds "and the administrators are
  told", but no such e-mail is designed). Why: the owner chose not to invent an e-mail (17/12/2026).
- **Pagers under each card of secrets, the grants and the offboarding list**. Why: 10 rows a page everywhere (owner,
  10/12/2026).
- **People drawn with the shared avatar on the grants list** (the demo draws initials). Why: photos replace avatars
  everywhere (owner, 10/12/2026).

## Checks

- `vault-walkthrough.js`: 129 passed, 0 failed, in 30 s (fresh database)
- The other walkthroughs, each on a fresh database: skeleton 104 passed, accounts 178, static-tables 111, printouts 88,
  projects 170, hosting 119, search-import 95; 0 failed in each
- `tests/unit/vault-access.test.js`: 12 passed (also run by the walkthrough)
- Rule checks run here: colours, files, design, choices and the secrets scan's patterns on the new files: passed
- CI: not run yet (the branch had not been pushed when this was written)
- Screens looked at: the Vault page, a revealed secret, a project's Secrets tab (as dev1), Add Secret, a server's record,
  the Offboarding Report and the filtered Vault page, at 1440 and 390 px, light and dark; the walkthrough checks the
  layout rules on every vault page and dialog at both widths and themes

## Not verified

- CI on the branch's last push: to be checked after the push.
- `commits.js`: the commit messages are written by whoever commits.
- The printouts were made by the walkthrough with a system Chromium (`PDF_CHROMIUM_PATH`), not the bundled one.
- Real devices.

## Files outside the package's own module

- `src/shared/crypto/key-provider.js`: `addVersion()` (a new key version for rotation) and a reload when the key file
  changes. It stays the only code that reads or writes the key.
- `scripts/vault/keygen.js`: its comment points to `rotate-key.js --new-key`.
- `src/modules/settings/settings.groups.js` and `public/js/sections/admin-settings.js`: the vault's three settings, and a
  `reveals` unit (the demo shows "30 reveals") in `LIMITS` and `UNIT`.
- `public/js/core/nav.js`: the Vault module (My Secrets, Company Secrets, Offboarding Report), its pages, and the bottom
  bar's Vault going to `#vault`.
- `public/js/sections/project-record.js`: the Secrets tab, the Set Up strip's secret and grant steps, the Members tab's
  link to the Offboarding Report, and Remove Member's offer of it (as WP3's report asked).
- `public/js/sections/servers.js`: the server's Secrets card in place of WP4's note (as WP4's report asked).
- `scripts/build-icons.js`, `public/assets/icons.svg`: four icons (`panels-top-left`, `rotate-cw`, `shield-plus`,
  `user-round-x`). `public/css/output.css` rebuilt.
- `README.md`, `CONVENTIONS.md`: the vault's sections.

## For the next packages

- **WP7**: secrets are written through `vault.service.create` rules (`resolveScope`, `canAddAt`) and encrypted with
  `aes-gcm.encrypt(JSON.stringify(payload))`; `vault.templates.buildPayload(code, input)` checks a row the way Add
  Secret does. The restore drill's canary can be read with `POST /api/vault/secrets/:id/reveal` or by decrypting with
  `aes-gcm.decrypt`. Key custody: `rotate-key.js --new-key` writes a new key file version; its offline copies must be
  renewed after a rotation. The vault's tabs are in `nav.js` (`vault` module): add Import Passwords and Restore Drill and
  Keys there.
- **WP12**: the Dashboard's "Secrets Not Rotated" tile can link to `#vault?filter=rotation`; the count is
  `GET /api/vault/secrets?filter=rotation` (`meta.total`). The vault exports nothing else.
- **G1/G2**: vault pictures must show masked values only.
- **Everyone**: never read `secret_grants` or decide a secret's access outside `vault.access.js`.
