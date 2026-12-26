'use strict';

/*
 * The billing module's daily job (loaded by src/shared/jobs, run by scripts/cron/daily.js):
 *
 *   billing.overdue   e-mails each active administrator the invoices that became overdue that day (due the day before, with
 *                     a balance), one message a person (D5's design). Nothing is sent when none did. The job_runs row
 *                     (src/shared/jobs) keeps a second run the same day from sending again; after days it did not finish,
 *                     the next run includes the invoices of those days (billing.service.becameOverdue).
 */
const { register } = require('../../shared/jobs');
const mail = require('../../shared/mail');
const service = require('./billing.service');
const { addDays } = require('./billing.common');
const { overdueMail } = require('./billing.mail');

const JOB = 'billing.overdue';

async function overdue({ today, tx }) {
  const invoices = await service.becameOverdue(today, JOB, tx.connection);
  if (!invoices.length) return 'none became overdue';
  const people = await service.administrators(tx.connection);
  let sent = 0;
  for (const person of people) {
    const r = await mail.send({ to: person.email, ...overdueMail({ person, invoices, yesterday: addDays(today, -1) }) });
    if (r.sent) sent += 1;
  }
  const what = `${invoices.length} overdue ${invoices.length === 1 ? 'invoice' : 'invoices'}`;
  if (!sent) throw new Error(`${what} could not be e-mailed to anyone`);
  return `${what}, ${sent} ${sent === 1 ? 'message' : 'messages'}${sent < people.length ? `; ${people.length - sent} not sent` : ''}`;
}

register(JOB, overdue);

module.exports = { overdue };
