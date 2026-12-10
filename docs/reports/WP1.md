# WP1 report

- Package: WP1 Accounts and security (2FA, Forgot Password, the lockout, re-authentication, Manage Users, profile photos)
- Branch: accounts
- Last commit: see the branch head (this report is the last commit)
- Done by: swizfcodes
- Date: 10/12/2026

## Built (against the brief, item by item)

- **1, 2FA (TOTP, `otplib`)** for every user. First sign-in is on the sign-in page, as the demo draws it: Choose Your
  Password (the one-time password, the new one with its four rules ticking, the confirmation), then Set Up Two-Step
  Sign-In (three numbered steps, the QR picture from `qrcode`, the key as text in groups of four with Copy, the first
  code), then Save Your Recovery Codes (ten codes shown once, numbered, Copy and Download, "I have saved my recovery
  codes" before Continue). The TOTP secret is 20 random bytes, encrypted through `src/shared/crypto/aes-gcm.js` into
  `users.totp_*`; it is turned on only when the first code confirms it. Recovery codes are kept only as bcrypt hashes
  (`user_recovery_codes`) and each works once. No screen or route opens before enrolment: `requireAuth` answers 403
  `PASSWORD_CHANGE_REQUIRED`, then `TWO_FACTOR_SETUP_REQUIRED`, to everything but the setup steps, and the app shell sends
  an unfinished session back to the sign-in page.
- **2, sign-in**: the username and password, then a code or a recovery code. With 2FA on, the password step gives only a
  5-minute sign-in ticket in its own HttpOnly cookie (`ois_signin`, sent only to `/api/auth`); the session row is made
  only after the code (`POST /api/auth/login/verify`). A wrong username and a wrong password get the same answer. A
  recovery code is audited and the page then says how many are left before the app opens. A code is never accepted twice
  (`users.totp_last_step`). A reload of the sign-in page resumes the step the person is at.
- **3, throttle and lockout**: CIRERMS's throttle stays. On top, a wrong password, a wrong code or a wrong recovery code
  counts against the account; at `auth.lockout_attempts` (5) in a row it locks for `auth.lockout_minutes` (15), both
  seeded settings on the Settings page's Sign-in card. A locked account is refused before its password is checked (423
  `ACCOUNT_LOCKED`, with the seconds left), and the sign-in page says the time it opens on the person's clock. Manage
  Users shows it as Locked, its dialog says until when, and Unlock (`POST /api/users/:id/unlock`) opens it. Failed sign-ins
  (`SIGN IN FAILED`, with why), lockouts (`LOCKOUT`) and unlocks are audited.
- **4, Forgot Password** (CIRERMS's K2, copied): `POST /api/auth/forgot-password` and `/reset-password`, public and
  throttled; a 6-digit code e-mailed (the D5 e-mail, the code in the body only), kept as an HMAC, valid 10 minutes and
  once, 5 wrong tries, 3 codes an account an hour; the same answer whatever the username; a success ends every session
  and is audited. It resets the password only: signing in afterwards still needs the 2FA code, and both pages say so. No
  code is logged or audited.
- **5, re-authentication**: `POST /api/auth/confirm` (the password or a 2FA code) stamps `user_sessions.confirmed_at`, is
  throttled and audited. The shared dialog is `js/shell/confirm-identity.js`, drawn as the demo's vault draws "Confirm It
  Is You". `requireConfirmed(minutes)` in `src/middleware/auth.js` is the server's check (see *For the next packages*).
- **6, Manage Users** (`admin.users`), rebuilt to the demo: Name (avatar, name, username), Role, 2FA (On, Off, Not
  enrolled yet) and Status; search, Role and Status filters. The account's dialog: the avatar and name, Role, E-mail,
  Two-Step Sign-In, Status, Last Sign In, Password, Created; Deactivate or Reactivate, Reset 2FA and Unlock at the left,
  Reset Password and Edit at the right; never on your own account. **Reset 2FA** clears the secret and the recovery codes,
  ends the person's sessions, is audited, and they enrol again at their next sign-in. The warning when fewer than two
  active administrators have 2FA (the count comes with every page of the list). CIRERMS's guards stay (`SELF_DEACTIVATE`,
  `LAST_ADMIN`, `SELF_ROLE_CHANGE`, `SELF_RESET`), with `SELF_RESET_2FA` added.
- **7, Manage Roles, the Audit Trail and Change Password** work on standalone accounts. The audit trail is drawn as the
  demo: Time, Action, Record (with its table under it) and By, now with the person's avatar; its drop list covers every
  field `CONVENTIONS.md` names, and a photo's file name.
- **8, sessions**: the idle lock, sign-out ending the row and a password change ending the person's other sessions (as
  S0 built them) are kept and checked.
- **9, seeds**: `002_accounts.sql` (the two sign-in settings; no grants to the Developer role);
  `demo/002_accounts.sql` (`lead1`, `dev1`, `dev2`, a locked `locked1` and an inactive `inactive1`, with demo passwords and
  e-mail addresses) and `demo/002_accounts.js` (the fixed demo TOTP secrets of those accounts and `admin`, encrypted with
  the machine's vault key; see *Rule changes*).
- **10, profile photos**: My Photo in the account menu and a Photo row in Manage Users' Add and Edit dialogs (Change,
  Remove; saved with the dialog). JPEG, PNG or WebP from the bytes, at most 2 MB, the pixel size capped before decoding
  (10,000 a side, 25 million in all); cropped to the centre square, 256 px, written as a new JPEG (quality 85, no EXIF or
  ICC profile, transparency flattened onto grey) in `storage/photos/<32 hex>.jpg` (gitignored). The new file is written
  first, the row and its audit row are one transaction, and the old file is deleted only after the commit. Served only to
  signed-in users by `GET /api/profile/photo/:userId` (`Cache-Control: private`, `nosniff`, the version in the URL),
  never as a static file. `PUT`/`DELETE /api/profile/photo` (your own) and `PUT`/`DELETE /api/users/:id/photo`
  (`admin.users` edit). Audited as `PHOTO_SET` and `PHOTO_REMOVE`, saying only whether a photo exists. One image helper,
  `src/shared/image.js` (`processSquare`), ready for WP3's logos; one person shape, `src/shared/person.js` (`personDto`),
  used by `/api/auth/me`, the users list and record, and the audit trail's `performedBy`. The shared avatar
  (`js/ui/avatar.js`) takes a person, draws the photo or the initials at the same size and in the same circle, and falls
  back to the initials when the image fails to load (a listener). It is on the account button (rail and phone header),
  the account menu, the lock screen, Manage Users (list, cards and dialogs) and the audit trail (list, cards and the
  entry). `npm run check:host` gained an Images check (JPEG, PNG and WebP decoded and written as JPEG; `storage/photos/`
  writable).
- **11, page size 10**: Manage Users, Manage Roles and the Audit Trail page at 10 through one shared constant on the
  server (`src/shared/paging.js`) and the client's `pager.js` (`PAGE_SIZE = 10`, which `list-view.js` reads); the comments
  that said 25 say 10.
- **12, `README.md`** (the demo accounts, marked development-only, and the 2FA step) and **`CONVENTIONS.md`** (*Sign-in and
  2FA* and *Profile photos* "As built", the demo JS seeds under *Migrations*, the new audit actions).

Copied from CIRERMS: `auth.reset.js` (adapted to usernames and to the 2FA note), `auth.mail.js` (redrawn to D5's e-mail),
the reset code repo functions, the `password_reset_codes` table (with the bookkeeping columns added) and the
forgot-password route.

## Decisions taken where the brief and the design were silent

- **Where first sign-in happens**: on the sign-in page, as the demo draws it (step 1 of 2, step 2 of 2, the codes), not as
  S0's forced Change Password dialog in the app shell. A reset account that already has 2FA signs in with its code and
  then chooses its password there ("The password you were given works once", no step count).
- **The session before enrolment**: an account without 2FA gets a session after its password that opens only the setup
  routes. "The session row is made only after both" holds for every account that has 2FA; one that has none cannot give
  a code yet.
- **A locked account's answer** says it is locked (and until when) without checking the password, so the lock cannot be
  used to test passwords. It does tell that the username exists, but only for an account already under attack; the brief
  asks for the time it opens.
- **The lock time** is sent as seconds left (by the database clock) and shown on the browser's clock, so no time zone
  setting is needed before WP2's `system.time_zone`.
- **What counts against the lockout**: wrong passwords, wrong codes and wrong recovery codes, in a row. A right password
  does not clear the count until the code is right too. A Forgot Password reset does not unlock a locked account.
- **Reset 2FA** is refused on your own account (`SELF_RESET_2FA`) and on a deactivated one, as Reset Password is.
- **2FA column**: On; Off (an account that signed in before but has no 2FA, i.e. after Reset 2FA); Not enrolled yet (an
  account that has not signed in, or still must choose its password).
- **Your own account's dialog** has only Close, as the demo draws it (S0 offered Edit). Your own photo is changed through
  My Photo.
- **`otplib` 13** (the current major version; it has the replay guard built in). CIRERMS has no 2FA, so nothing was
  copied that needed version 12.
- **Recovery codes** are hashed with bcrypt (no server secret, so a key change does not kill them).
- **`express-rate-limit`**: 300 requests every 15 minutes per address on the public sign-in routes and confirm, as a wall
  above CIRERMS's failure throttle. The number is not a setting (the brief gives none).
- **Uploads** are the file's raw bytes (`application/octet-stream`) with `express.raw`, so no multipart library was added.
- **The photo's version** is `photo_updated_at` to the millisecond (`DATETIME(3)`), so a photo replaced within a second
  still shows.
- **The account menu**: My Photo is the third row of the first group (after Change Password and Lock Screen), so the
  demo's rows keep their order and focus; it shows the person's avatar in place of an icon.
- **No logo in the Forgot Password e-mail**: D5 draws one hosted logo, but the app has no public address to host it yet.
- **Page size**: one shared server constant (`src/shared/paging.js`) instead of a `PAGE_SIZE` literal in each service, as
  `CONVENTIONS.md` *API* asks. `tables.service.js` (WP2's) is untouched.

## Rule changes

- **Every route has `requirePrivilege(screen, action)`** (`CLAUDE.md`, `CONVENTIONS.md` *Access, audit and modules*):
  the new `profile` module is `public: true` and guards its routes with `requireAuth`, as `auth` does. Why: photos are
  "served only to signed-in users" and a Developer holds no screen privilege for them. Owner approved: yes, 10/12/2026
  (`docs/waves/wave-1-foundation.md`, owner decision 5). The work commit carries the `Rule change:` line.
- **"The CIRERMS migrator, unchanged"** (`CONVENTIONS.md` *Migrations*): `src/db/migrator.js` now also runs
  `src/db/seeds/demo/*.js` (each exporting `run(conn)`) after the SQL seeds, never in production. Why: the demo accounts'
  fixed 2FA secrets must be stored encrypted with each machine's own vault key, which a SQL file cannot do. Owner
  approved: yes, 10/12/2026, asked during this package. The work commit carries the `Rule change:` line.
- **"A new account changes its one-time password and enrols in 2FA before anything else (the shell shows those steps
  first)"** (`CONVENTIONS.md` *Sign-in and 2FA*): the steps are shown by the sign-in page, not the app shell, because the
  frozen demo draws them there (the demo is the standard). The shell only sends an unfinished session to that page.
  Owner approved: not asked separately; the demo the owner approved draws it this way. The work commit carries the
  `Rule change:` line.

## Not in the demo

- **My Photo** (account menu, with the person's avatar) and its dialog: not in the demo. Why: owner's decision, profile
  photos (10/12/2026; brief item 10).
- **The Photo row** in Manage Users' Add and Edit dialogs: not in the demo. Why: the same decision.
- **Photos in place of initials** on the account button, the account menu, the lock screen, Manage Users and the audit
  trail (the demo draws initials only). Why: the same decision.
- **The person's avatar in the audit trail's By column** and the entry's Performed By: the demo shows the username only.
  Why: photos replace avatars everywhere, and the brief puts it on the audit trail.
- **10 rows a page** on Manage Users, Manage Roles and the Audit Trail (the demo draws 25). Why: owner's decision, page
  size (10/12/2026; brief item 11).
- **Locked** in Manage Users (the Status pill, the "Sign-In Lock" row of the dialog and the Unlock button) and the
  "locked until" message on the sign-in page: the demo has the lockout settings but draws no locked account. Why: brief
  item 3 ("a locked account shows when it opens again; an administrator can unlock it").
- **The note after a recovery code** ("You have N codes left", then Continue to the App): not drawn. Why: brief item 2
  ("tells the person how many are left").
- **The audit pills** for `SIGN IN FAILED`, `LOCKOUT`, `PHOTO_SET` and `PHOTO_REMOVE`. Why: brief items 3 and 10.
- **A Sign Out link on the enrolment step** (the demo has one only on the password step), so a person can leave it.

## Checks

- `tests/e2e/accounts-walkthrough.js`: 178 passed, 0 failed, in 70 to 82 s (fresh database, MySQL 8.0.46, Chrome 158).
  It covers every item of the brief's Check: enrolment and the recovery codes, a code and a recovery code (the same one
  refused the second time), a wrong code, a code already used, the lockout and Unlock (through the dialog), Forgot
  Password (the code read from `storage/mail/`, not in the subject; a wrong code; an expired code; the same answer for an
  unknown username; every session ended; 2FA still asked; the code works once), Reset 2FA (through the dialog) forcing
  re-enrolment with the old recovery codes dead, re-authentication (the shared dialog, the stamp, a code, and
  `requireConfirmed`), the CSRF refusals, the Developer's 403s, and the audit rows of each with no password, key, code,
  hash or file name in any row or in the users list, a user, `/me` or the audit list. Photos: a JPEG with a GPS EXIF tag,
  a PNG and a WebP made by the test; stored as a 256 px JPEG with no EXIF; the old file removed; over 2 MB (413), an SVG
  and a text file named `.jpg` (422) and a broken PNG (422) refused; 401 without a session; `/photos/...` and
  `/storage/...` not served; an administrator allowed and a Developer refused another's photo; remove gives the initials
  back; no image bytes in a list. Each upload through My Photo shows in the account button, the menu, Manage Users and the
  audit trail at 1440 and 390 px, light and dark.
- `tests/e2e/skeleton-walkthrough.js`: 104 passed, 0 failed, in 22 to 26 s, before and after the accounts walkthrough on
  the same database (its sign-ins now pass the 2FA step; see *Files outside*).
- `npm run check:host` (away from the host): every check passed, the new Images check included.
- `npm run design:check`: passed. No hex, `rgb()`, palette colour or white added under `public/`; `choices.js` unchanged.
- CI: none yet (C1).
- Screens looked at, at 1440 and 390 px, light and dark: the sign-in page, the 2FA and recovery steps, Forgot Password,
  Manage Users, the account's dialog, Edit Account with its Photo row, My Photo, the account menu with a photo, the audit
  trail. At 1440 light only: the enrolment step, the recovery codes, the locked message. At 1440 dark: Confirm It Is You.
  At 390 light: Forgot Password's code step. At 390 dark: the "codes left" note.

## Not verified

- **On the host**: that `jimp` with its WebAssembly WebP codec decodes JPEG, PNG and WebP and encodes JPEG there (owner
  decision 1). `npm run check:host` now checks exactly that; it passed on a development machine. **Run it on the host
  before relying on photos.** If it fails, stop and tell the owner.
- E-mail through the real cPanel mailbox (the codes were read from `storage/mail/`).
- A real authenticator app scanning the QR picture (the codes were made from the key, the same way an app makes them).
- CI on GitHub (C1 is not merged).

## Files outside the package's own module

- `src/db/migrator.js`: runs the demo JS seeds (see *Rule changes*).
- `src/middleware/auth.js`: the setup gate (`requireAuth.allowSetup`; `allowPasswordChange` kept as its old name),
  `requireConfirmed`, the sign-in ticket cookie, and `res.append` for Set-Cookie so one answer can set two cookies.
- `src/shared/audit.js`: the four new actions; `photo_file` and `photo_updated_at` never kept.
- `src/shared/paging.js` (new), `src/shared/image.js` (new), `src/shared/person.js` (new).
- `src/modules/access/*`, `src/modules/audit/*`: the page size (brief item 11) and the audit trail's `performedBy`.
- `src/modules/settings/settings.groups.js` and `public/js/sections/admin-settings.js`: the Sign-in group and a `tries` unit.
- `public/js/ui/avatar.js`, `pill.js` (an optional icon, as the demo's kit has), `menu.js` (a `lead` node on an item),
  `list-view.js` (a card avatar takes a person), `pager.js` (10); `public/js/core/api.js` (`api.putBytes`);
  `public/js/shell/rail.js`, `phone.js`, `lock.js`, `session.js`, `password.js` (comment); `public/js/sections/app-shell.js`,
  `admin-common.js`, `admin-roles.js` (comment).
- `public/index.html`: the sign-in side is drawn by `auth.js`; the first step stays in the HTML.
- `scripts/build-icons.js` and `public/assets/icons.svg`: `smartphone`, `mail`, `arrow-right`, `shield-alert`.
- `scripts/check-host.js`: the Images check.
- `tests/e2e/helpers.js`: signing in with a 2FA code (`totpCode`, `apiSignIn`, `finishSetup`; a session kept per account
  and run, and the time steps used kept in the temp folder for a few minutes, since a code works once).
- `tests/e2e/skeleton-walkthrough.js`: its admin sign-in passes the 2FA step, and the new account's forced change is
  checked on the sign-in page (then enrolment) instead of in a dialog. Its checks are otherwise unchanged.
- `.gitignore`: `storage/photos/`. `package.json`, `package-lock.json`: `otplib`, `qrcode`, `express-rate-limit`, `jimp`,
  `@jimp/core`, `@jimp/wasm-webp` (all pure JavaScript; no native module).
- `README.md`, `CONVENTIONS.md`: as item 12.

## For the next packages

- **A person in a response**: select the person's columns (`PERSON_COLUMNS` in `src/shared/person.js`, or the same under
  an alias) and return `personDto(row)` (or `personDto(row, { prefix: 'lead_' })` for `lead_id`, `lead_full_name`,
  `lead_photo_file`, `lead_photo_updated_at`). Never return a photo's file name.
- **A person on a screen**: `avatar({ person, size })` from `js/ui/avatar.js`; in a list card, `card.avatar: (row) =>
  row.assignee`. Never draw initials or an `<img>` for a person by hand.
- **WP3's logos**: `processSquare(buffer, { format: 'png', flatten: false, codePrefix: 'LOGO', noun: 'logo' })`, the upload
  body from `profile.upload.js`'s pattern (raw bytes, 2 MB), and the same write-then-commit-then-delete sequence as
  `profile.service.js`. Add `project` beside `person` in `avatar.js`.
- **WP6's re-authentication**: on the reveal route, `requireAuth`, then `requireConfirmed(async () => settings.number(
  'vault.reauth_minutes'))` from `src/middleware/auth.js`; it answers 403 `REAUTH_REQUIRED` without a fresh stamp. In the
  browser, on `REAUTH_REQUIRED` call `confirmIdentity({ reason, confirmLabel: 'Confirm and Reveal', note })` from
  `js/shell/confirm-identity.js` and, when it resolves true, try again.
- **WP2's backup** must carry `storage/photos/` (owner decision 3); a missing photo falls back to the initials.
- **Walkthroughs**: sign in with `t.signIn(page, who)` (it passes the 2FA step for the demo accounts and reuses the
  session); `t.apiSignIn`, `t.finishSetup` and `t.totpCode(secret)` for the rest. A 2FA code works once.
- **Lists**: page through `pageOf(query)` from `src/shared/paging.js`.
