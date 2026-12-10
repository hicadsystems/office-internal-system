# What the host allows

The questions S0 must answer about the shared cPanel account (`docs/waves/wave-0-skeleton-and-design.md`, S0 item
10). **Status (06/12/2026): not yet answered.** The skeleton was built and tested away from the host; nobody has yet
deployed it to the cPanel account. Whoever does the first deployment (`deployment.md`) fills in each answer below,
with the date and how it was found, and removes this note.

| Question | Answer | How to find out |
|---|---|---|
| Node.js version | _not yet checked_ | cPanel > Setup Node.js App: the versions offered. The app needs 20 or later. `npm run check:host` prints the one in use |
| Is there a terminal (cPanel Terminal or SSH)? If not, how do migrations run? | _not yet checked_ | cPanel > Advanced > Terminal; cPanel > SSH Access. Without either, the Node.js app page's "Run JS script" button can run `migrate.js up` |
| Cron's shortest interval | _not yet checked_ | cPanel > Cron Jobs: the "Common Settings" list and whether `*/5` is accepted |
| SMTP limits (messages an hour, a day) | _not yet checked_ | the host's documentation or support; cPanel > Email Accounts > Connect Devices for the server and port |
| What cPanel's backups include: the home folder? the vault key file? | _not yet checked_ | cPanel > Backup / JetBackup: what a home-folder backup holds |
| Can the key sit outside the backed-up folders? | _not yet checked_ | the same: if every folder the account can write is backed up, record it (the accepted risk, `CONVENTIONS.md` *Hosting*) |
| Can the app be limited by IP (IP Blocker, `.htaccess`)? | _not yet checked_ | cPanel > Security > IP Blocker; whether `.htaccess` `Require ip` works for the app's domain |
| Can it sit behind Cloudflare Access? | _not yet checked_ | whether the domain's DNS can move to Cloudflare |
| How does Passenger restart the app? | _not yet checked_ | the Node.js app page's Restart button; or `touch tmp/restart.txt` in the app folder |
| Does Chromium run within the host's memory and process limits? | _not yet checked_ | `npm run check:host` on the host, with `PDF_CHROMIUM_PATH` empty and `PDF_TEMP_DIR` inside the app. **If it fails, stop and tell the owner: P1 depends on it** |
| SSH or cPanel's Git deployment (for a deploy workflow)? | Not needed: there is no deploy workflow; the developers deploy by hand (owner, 10/12/2026) | cPanel > SSH Access; cPanel > Git Version Control |

## What `npm run check:host` checks

Run it on the host after every deployment (by hand: there is no deploy workflow). It prints no secret.

| Check | Passes when |
|---|---|
| Node | the version is 20 or later (it also prints the platform and memory) |
| Database | a query answers |
| Sessions | a session row is written and read back (inside a transaction that is rolled back) |
| Mail | one message is sent to `--mail-to`, or to every active administrator with an e-mail address |
| Vault key | an encrypt and decrypt with the key from `VAULT_KEY_FILE` work, and a changed ciphertext is refused; it prints the key file's permissions (want `600`) |
| PDF | Chromium makes a one-page PDF (`@sparticuz/chromium` unpacked into `PDF_TEMP_DIR`, or `PDF_CHROMIUM_PATH`) |

`npm run check:host -- --skip mail,pdf` leaves checks out.

## Seen away from the host (06/12/2026)

On a Linux machine with Node 22 and MariaDB 10.11: every check passed, the PDF both through a system Chrome
(`PDF_CHROMIUM_PATH`) and through the bundled `@sparticuz/chromium` 153 unpacked into a folder inside the app
(`PDF_TEMP_DIR=./.chromium`, about 2 seconds the first time). That says the code works; only the host can say whether
its limits allow it.
