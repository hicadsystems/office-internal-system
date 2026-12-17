#!/usr/bin/env node
'use strict';

/*
 * Demo secrets for development and tests only (WP6): invented values on the demo projects, environments and servers,
 * encrypted with THIS machine's development vault key. Never run in production: the migrator runs it through
 * src/db/seeds/demo/006_vault.js (the demo seeds never run when NODE_ENV=production), and the command refuses there.
 *
 *   npm run seed                      runs it with the other demo seeds
 *   node scripts/vault/seed-demo.js   runs it alone (the database from .env)
 *
 * Every value is visibly fake (demo-Not-A-Real-...), and the addresses are documentation ranges (203.0.113.x,
 * .example). It adds a production secret, a secret on a server, company secrets, a wiped one, one not rotated for a
 * long time, a grant (dev1 to the Fleet Tracker production database, for 30 days) and an expired grant (dev1 to every
 * secret of Fleet Tracker's Live environment, ended yesterday). A secret is added only when no secret has its label,
 * and a grant only when that person has none to that target, so a rerun changes nothing.
 * DEMO_SECRETS is exported so the walkthrough can prove no plaintext appears anywhere but a reveal.
 */
const path = require('path');

// invented, development only: never a real credential
const pw = (n) => `demo-Not-A-Real-Pass-${n}`;
const DEMO_SECRETS = Object.freeze([
  { label: 'Fleet Tracker production database', template: 'DATABASE', env: 'https://fleet.lagoon.example', days: 106,
    payload: { fields: { host: 'db.internal.example', port: '3306', name: 'fleet_live', user: 'fleet_app', password: pw('7') }, pairs: [], notes: 'Demo notes: rotate after every staff change.' } },
  { label: 'Fleet Tracker production mail (SMTP)', template: 'GENERIC', env: 'https://fleet.lagoon.example', days: 40,
    payload: { fields: {}, pairs: [{ key: 'SMTP_USER', value: 'fleet@mail.example' }, { key: 'SMTP_PASSWORD', value: pw('11') }], notes: '' } },
  { label: 'Fleet Tracker staging database', template: 'DATABASE', env: 'https://staging-fleet.hicad.example', days: 27,
    payload: { fields: { host: 'db-staging.internal.example', port: '3306', name: 'fleet_staging', user: 'fleet_stage', password: pw('8') }, pairs: [], notes: '' } },
  { label: 'Google Maps API key', template: 'GENERIC', project: 'Fleet Tracker', days: 282,
    payload: { fields: {}, pairs: [{ key: 'API_KEY', value: 'demo_key_0000000000000000' }, { key: 'ACCOUNT_EMAIL', value: 'maps@ois.example' }], notes: 'Restricted to the fleet domains.' } },
  { label: 'Mapbox token (old)', template: 'GENERIC', project: 'Fleet Tracker', days: 442, wiped: 45, payload: null },
  { label: 'Health Board production database', template: 'DATABASE', env: 'https://www.khb.example', days: 217,
    payload: { fields: { host: 'sql.internal.example', port: '1433', name: 'khb_site', user: 'khb_web', password: pw('9') }, pairs: [], notes: '' } },
  { label: 'SMS gateway (Termii)', template: 'GENERIC', project: 'Greenfield Results', days: 107,
    payload: { fields: {}, pairs: [{ key: 'TERMII_API_KEY', value: 'demo_termii_000000000000' }], notes: '' } },
  { label: 'vps-lagos-01 root', template: 'VPS', server: 'vps-lagos-01', days: 317,
    payload: { fields: { ip: '203.0.113.21', port: '22', user: 'root', password: pw('10') }, pairs: [], notes: 'Key-only sign-in is the next step.' } },
  { label: 'cp-shared-01 cPanel', template: 'CPANEL', server: 'cp-shared-01', days: 19,
    payload: { fields: { url: 'https://cp1.host.example:2083', user: 'hicadcp', password: pw('12') }, pairs: [], notes: '' } },
  { label: 'Domain registrar (Whogohost)', template: 'GENERIC', company: true, days: 194,
    payload: { fields: {}, pairs: [{ key: 'ACCOUNT_EMAIL', value: 'domains@ois.example' }, { key: 'PASSWORD', value: pw('13') }], notes: '' } },
  { label: 'Google Play developer account', template: 'GENERIC', company: true, days: 381,
    payload: { fields: {}, pairs: [{ key: 'ACCOUNT_EMAIL', value: 'play@ois.example' }, { key: 'PASSWORD', value: pw('14') }], notes: '' } },
  { label: 'Cloud root (Azure)', template: 'GENERIC', company: true, days: 63,
    payload: { fields: {}, pairs: [{ key: 'TENANT', value: 'ois-demo.example' }, { key: 'ROOT_PASSWORD', value: pw('15') }], notes: 'Break glass only.' } },
]);

/** Every invented plaintext above that is secret enough to look for (passwords, keys, the notes). */
const DEMO_PLAINTEXTS = Object.freeze(DEMO_SECRETS.flatMap((s) => (s.payload ? [
  ...Object.entries(s.payload.fields).filter(([k]) => k === 'password').map(([, v]) => v),
  ...s.payload.pairs.map((p) => p.value),
  ...(s.payload.notes ? [s.payload.notes] : []),
] : [])));

async function one(conn, sql, params) {
  const [rows] = await conn.query(sql, params);
  return rows[0] || null;
}

async function scopeOf(conn, s) {
  if (s.company) return { scope_type: 'company', project_id: null, environment_id: null, server_id: null };
  if (s.server) {
    const r = await one(conn, 'SELECT id FROM servers WHERE name = ?', [s.server]);
    return r && { scope_type: 'server', project_id: null, environment_id: null, server_id: r.id };
  }
  if (s.env) {
    const r = await one(conn, 'SELECT e.id FROM environments e JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL WHERE e.url = ?', [s.env]);
    return r && { scope_type: 'environment', project_id: null, environment_id: r.id, server_id: null };
  }
  const r = await one(conn, 'SELECT id FROM projects WHERE name = ? AND deleted_at IS NULL', [s.project]);
  return r && { scope_type: 'project', project_id: r.id, environment_id: null, server_id: null };
}

async function run(conn) {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo secrets never go into production.');
  // required here, so a machine without a key only skips this seed
  const aesGcm = require('../../src/shared/crypto/aes-gcm'); // eslint-disable-line global-require
  const keyProvider = require('../../src/shared/crypto/key-provider'); // eslint-disable-line global-require
  try {
    keyProvider.assertReady();
  } catch (_) {
    console.warn('[seed] No vault key: no demo secrets. Run npm run vault:keygen, then npm run seed.');
    return 0;
  }
  let written = 0;
  for (const s of DEMO_SECRETS) {
    if (await one(conn, 'SELECT id FROM secrets WHERE label = ? LIMIT 1', [s.label])) continue;
    const scope = await scopeOf(conn, s);
    if (!scope) continue; // its project, environment or server is not in this database
    const box = s.payload ? aesGcm.encrypt(JSON.stringify(s.payload)) : null;
    await conn.query(
      `INSERT INTO secrets (scope_type, project_id, environment_id, server_id, template, label, key_version, iv, auth_tag, ciphertext,
                            last_rotated_at, wiped_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP() - INTERVAL ? DAY, IF(? IS NULL, NULL, UTC_TIMESTAMP() - INTERVAL ? DAY))`,
      [scope.scope_type, scope.project_id, scope.environment_id, scope.server_id, s.template, s.label,
        box ? box.keyVersion : null, box ? box.iv : null, box ? box.tag : null, box ? box.ciphertext : null,
        s.days, s.wiped || null, s.wiped || 0]
    );
    written += 1;
  }

  // the grants: dev1 (a member of Fleet Tracker) to its production database for 30 days, and an expired grant to
  // every secret of its Live environment, granted by its lead
  const dev1 = await one(conn, "SELECT id FROM users WHERE username = 'dev1'");
  const lead1 = await one(conn, "SELECT id FROM users WHERE username = 'lead1'");
  const prodDb = await one(conn, "SELECT id FROM secrets WHERE label = 'Fleet Tracker production database' LIMIT 1");
  const live = await one(conn, "SELECT e.id FROM environments e WHERE e.url = 'https://fleet.lagoon.example' LIMIT 1");
  if (dev1 && lead1 && prodDb && !(await one(conn, 'SELECT id FROM secret_grants WHERE user_id = ? AND secret_id = ?', [dev1.id, prodDb.id]))) {
    await conn.query(
      'INSERT INTO secret_grants (secret_id, user_id, granted_by, expires_on, created_at) VALUES (?, ?, ?, CURDATE() + INTERVAL 30 DAY, UTC_TIMESTAMP() - INTERVAL 2 DAY)',
      [prodDb.id, dev1.id, lead1.id]
    );
    written += 1;
  }
  if (dev1 && lead1 && live && !(await one(conn, 'SELECT id FROM secret_grants WHERE user_id = ? AND environment_id = ?', [dev1.id, live.id]))) {
    await conn.query(
      'INSERT INTO secret_grants (environment_id, user_id, granted_by, expires_on, created_at) VALUES (?, ?, ?, CURDATE() - INTERVAL 1 DAY, UTC_TIMESTAMP() - INTERVAL 20 DAY)',
      [live.id, dev1.id, lead1.id]
    );
    written += 1;
  }
  return written;
}

module.exports = { run, DEMO_SECRETS, DEMO_PLAINTEXTS };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') }); // eslint-disable-line global-require
  (async () => {
    const mysql = require('mysql2/promise'); // eslint-disable-line global-require
    const config = require('../../src/config'); // eslint-disable-line global-require
    const conn = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, database: config.db.database, timezone: 'Z' });
    try {
      console.log(`Demo secrets and grants written: ${await run(conn)}.`);
    } finally {
      await conn.end();
    }
  })().catch((err) => {
    console.error(`Could not write the demo secrets: ${err.message}`);
    process.exit(1);
  });
}
