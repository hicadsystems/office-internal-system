'use strict';

const app = require('./app');
const config = require('./config');
const db = require('./db');
const { privilegeCatalogue } = require('./modules');
const accessService = require('./modules/access/access.service');
const keyProvider = require('./shared/crypto/key-provider');
const mail = require('./shared/mail');

async function start() {
  // production refuses to start without the vault key (development warns and carries on)
  try {
    keyProvider.assertReady();
  } catch (err) {
    if (config.isProduction) {
      console.error(`[OIS] ${err.message}`);
      process.exit(1);
    }
    console.warn(`[OIS] ${err.message} (run npm run vault:keygen)`);
  }

  try {
    await db.ping();
  } catch (err) {
    console.error(`[OIS] Database connection failed (${config.db.host}:${config.db.port}/${config.db.database}): ${err.message}`);
    process.exit(1);
  }

  // the privilege catalogue from the module manifests; the Administrator gets new privileges
  try {
    await accessService.syncCatalogue(privilegeCatalogue());
  } catch (err) {
    console.error(`[OIS] Could not sync the privilege catalogue (run npm run migrate): ${err.message}`);
    process.exit(1);
  }

  // No timers here: the host may stop the process at any time. Scheduled work is a job in src/shared/jobs,
  // run by the daily cron entry (scripts/cron/daily.js).
  const server = app.listen(config.port, config.host, (err) => {
    // Express 5 passes a listen error (a port in use) to this callback instead of throwing
    if (err) {
      console.error(`[OIS] Could not listen on ${config.host}:${config.port}: ${err.message}`);
      process.exit(1);
    }
    console.log(`[OIS] Server listening on http://${config.host}:${config.port} (env=${config.env})`);
    (config.isProduction && !mail.configured() ? console.warn : console.log)(`[OIS] ${mail.describe()}`);
  });

  const shutdown = async (signal) => {
    console.log(`[OIS] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
