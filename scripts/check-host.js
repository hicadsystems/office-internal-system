#!/usr/bin/env node
'use strict';

/*
 * npm run check:host: what this machine can do, checked one by one (S0). Run it on the host after a deploy and
 * on a new host before trusting it. It prints no secret: no key, password, token or e-mail body.
 *
 *   1. Node        the version (the app needs 20 or later)
 *   2. Database    a query
 *   3. Sessions    a session row written and read back (inside a transaction that is rolled back)
 *   4. Mail        one short message to --mail-to, or else to every active administrator with an e-mail
 *   5. Vault key   an encrypt and decrypt with the key from VAULT_KEY_FILE (or VAULT_KEY_<n>)
 *   6. PDF         one one-page Print List made by the app's renderer (src/shared/printouts, P1: the real template,
 *                  fonts and mark) with Chromium (puppeteer-core and @sparticuz/chromium, unpacked into PDF_TEMP_DIR;
 *                  or PDF_CHROMIUM_PATH; on Windows an installed Chrome or Edge)
 *   7. Images      profile photos (WP1): jimp, with no native module, decodes a JPEG, a PNG and a WebP drawn here and
 *                  writes each as a 256 px JPEG (src/shared/image.js), and storage/photos/ can be written
 *
 *   npm run check:host                         all seven
 *   npm run check:host -- --skip mail,pdf      leave some out
 *   npm run check:host -- --mail-to a@b.c      where the test message goes
 *
 * Exits 0 when every check that ran passed, 1 otherwise. Each line says what passed, or why it failed.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('../src/config');
const db = require('../src/db');

const argAt = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : '';
};
const skip = new Set(argAt('skip').split(',').map((s) => s.trim()).filter(Boolean));
let failed = 0;

function line(ok, name, detail) {
  if (!ok) failed += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name.padEnd(10)} ${detail}`);
}

async function check(name, fn) {
  if (skip.has(name.toLowerCase())) {
    console.log(`  skip  ${name}`);
    return;
  }
  const started = Date.now();
  try {
    const detail = await fn();
    line(true, name, `${detail} (${Date.now() - started} ms)`);
  } catch (err) {
    // the message only: never a whole error object (a database error carries its statement)
    line(false, name, (err && err.message) || String(err));
  }
}

async function checkNode() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) throw new Error(`Node ${process.versions.node}: the app needs 20 or later`);
  return `Node ${process.versions.node} on ${process.platform} ${process.arch}, ${Math.round(os.totalmem() / 1048576)} MB memory`;
}

async function checkDatabase() {
  const [row] = await db.query('SELECT VERSION() AS v, DATABASE() AS d, NOW() AS t');
  return `${row.v}, database ${row.d}`;
}

class Rollback extends Error {}

async function checkSessions() {
  const sid = crypto.randomBytes(16).toString('hex');
  let seen = null;
  try {
    await db.transaction(async (tx) => {
      const [role] = await tx.query('SELECT id FROM roles ORDER BY id LIMIT 1');
      if (!role) throw new Error('no role exists: run npm run seed');
      const user = await tx.query(
        "INSERT INTO users (username, full_name, password_hash, role_id, is_active) VALUES (?, 'Host check', 'x', ?, 0)",
        [`check-${sid.slice(0, 12)}`, role.id]
      );
      await tx.query('INSERT INTO user_sessions (id, user_id, ip_address, user_agent) VALUES (?, ?, NULL, ?)', [sid, user.insertId, 'check:host']);
      [seen] = await tx.query('SELECT id, user_id FROM user_sessions WHERE id = ?', [sid]);
      throw new Rollback();
    });
  } catch (err) {
    if (!(err instanceof Rollback)) throw err;
  }
  if (!seen || seen.id !== sid) throw new Error('the session row could not be read back');
  return 'a session row written and read back (rolled back)';
}

async function checkMail() {
  // eslint-disable-next-line global-require
  const mail = require('../src/shared/mail');
  if (!mail.configured() && config.isProduction) throw new Error('SMTP_HOST is not set');
  let to = argAt('mail-to');
  if (!to) {
    const admins = await db.query(
      `SELECT u.email FROM users u JOIN roles r ON r.id = u.role_id
        WHERE r.full_access = 1 AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''`
    );
    to = admins.map((a) => a.email).join(', ');
  }
  if (!to) throw new Error('no address: pass --mail-to, or give an active administrator an e-mail address');
  const r = await mail.send({ to, subject: 'OIS host check', text: `The host check sent this message at ${new Date().toISOString()}.\n` });
  if (!r.sent) throw new Error(`not sent (${r.reason})`);
  const count = to.split(',').length;
  return mail.configured() ? `sent to ${count} address${count === 1 ? '' : 'es'} through ${config.mail.smtpHost}` : `written to ${path.relative(config.rootDir, r.file)} (no SMTP_HOST)`;
}

async function checkVaultKey() {
  // eslint-disable-next-line global-require
  const keyProvider = require('../src/shared/crypto/key-provider');
  // eslint-disable-next-line global-require
  const aes = require('../src/shared/crypto/aes-gcm');
  const source = keyProvider.describeSource();
  const probe = crypto.randomBytes(24).toString('hex');
  const sealed = aes.encrypt(probe);
  if (aes.decrypt(sealed) !== probe) throw new Error('decrypt did not return what was encrypted');
  const tampered = { ...sealed, ciphertext: Buffer.from(sealed.ciphertext) };
  tampered.ciphertext[0] ^= 1;
  let refused = false;
  try { aes.decrypt(tampered); } catch (_) { refused = true; }
  if (!refused) throw new Error('a changed ciphertext was not refused');
  let where = source.source;
  if (config.vault.keyFile) {
    const mode = fs.statSync(config.vault.keyFile).mode & 0o777;
    where = `${config.vault.keyFile} (permissions ${mode.toString(8)})`;
  }
  return `key version ${source.current} from ${where}; encrypt, decrypt and tamper check passed`;
}

async function checkPdf() {
  // the app's own renderer (P1): a short Print List through the real template, fonts and mark, as a screen makes it
  // eslint-disable-next-line global-require
  const printouts = require('../src/shared/printouts');
  try {
    const started = Date.now();
    const pdf = await printouts.renderPdf('static-table-list', {
      title: 'Host Check',
      generatedBy: 'check:host',
      subtitle: `2 entries | Printed ${await printouts.today()}`,
      filters: [{ label: 'Search', value: '' }, { label: 'Status', value: 'All' }],
      table: {
        columns: [{ label: 'No', kind: 'index', w: '6%' }, { label: 'Name', key: 'name', kind: 'name' }, { label: 'Code', key: 'code', kind: 'code' }],
        rows: [{ name: 'First', code: 'FIRST' }, { name: 'Second', code: 'SECOND' }],
      },
    });
    if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('the result is not a PDF');
    const text = pdf.toString('latin1');
    const pages = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
    if (!/Inter/.test(text)) throw new Error('the PDF was made without the Inter font: the templates folder\'s fonts did not load');
    const where = config.pdf.chromiumPath ? `PDF_CHROMIUM_PATH (${config.pdf.chromiumPath})`
      : process.platform === 'win32' ? 'an installed Chrome or Edge' : `@sparticuz/chromium in ${config.pdf.tempDir || os.tmpdir()}`;
    return `${pages} page, ${pdf.length} bytes, Inter embedded, in ${Date.now() - started} ms, by the browser from ${where}`;
  } finally {
    await printouts.close();
  }
}

async function checkImages() {
  // eslint-disable-next-line global-require
  const { processSquare } = require('../src/shared/image');
  const { createJimp } = await import('@jimp/core');
  const { defaultFormats, defaultPlugins } = await import('jimp');
  const webp = (await import('@jimp/wasm-webp')).default;
  const Jimp = createJimp({ formats: [...defaultFormats, webp], plugins: defaultPlugins });
  const done = [];
  for (const mime of ['image/jpeg', 'image/png', 'image/webp']) {
    const source = await new Jimp({ width: 320, height: 200, color: 0x3a6ea5ff }).getBuffer(mime);
    const out = await processSquare(source);
    const back = await Jimp.fromBuffer(out.buffer);
    if (out.mime !== 'image/jpeg' || back.width !== 256 || back.height !== 256) throw new Error(`${mime} did not come out as a 256 px JPEG`);
    done.push(mime.split('/')[1].toUpperCase());
  }
  const dir = path.join(config.rootDir, 'storage', 'photos');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const probe = path.join(dir, `.check-${crypto.randomBytes(4).toString('hex')}`);
  fs.writeFileSync(probe, 'x', { mode: 0o600 });
  fs.unlinkSync(probe);
  return `${done.join(', ')} decoded and written as 256 px JPEGs; storage/photos/ is writable`;
}

async function main() {
  console.log(`[OIS] Host check (env=${config.env})`);
  await check('Node', checkNode);
  await check('Database', checkDatabase);
  await check('Sessions', checkSessions);
  await check('Mail', checkMail);
  await check('Vault key', checkVaultKey);
  await check('PDF', checkPdf);
  await check('Images', checkImages);
  console.log(failed ? `[OIS] ${failed} check${failed === 1 ? '' : 's'} failed.` : '[OIS] Every check passed.');
}

main()
  .then(async () => { await db.close(); process.exit(failed ? 1 : 0); })
  .catch(async (err) => {
    console.error(`[OIS] The host check stopped: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
