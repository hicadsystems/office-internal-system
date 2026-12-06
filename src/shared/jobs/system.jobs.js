'use strict';

/*
 * The system's own daily job. system.heartbeat e-mails every active administrator with an e-mail address a
 * one-line note that the daily jobs ran, so a stopped cron job is noticed.
 */
const { register } = require('./index');
const mail = require('../mail');

register('system.heartbeat', async ({ today, tx }) => {
  const admins = await tx.query(
    `SELECT u.email FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''`
  );
  if (!admins.length) return 'no administrator has an e-mail address';
  let sent = 0;
  for (const { email } of admins) {
    const r = await mail.send({
      to: email,
      subject: `OIS: the daily jobs ran (${today.split('-').reverse().join('/')})`,
      text: `The Office Internal System's daily jobs ran on ${today.split('-').reverse().join('/')}.\n`,
    });
    if (r.sent) sent += 1;
  }
  if (!sent) throw new Error('the heartbeat e-mail could not be sent');
  return `sent to ${sent} administrator${sent === 1 ? '' : 's'}`;
});
