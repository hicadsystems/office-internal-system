'use strict';

/*
 * The tasks module's daily job (loaded by src/shared/jobs, run by scripts/cron/daily.js):
 *
 *   tasks.due   e-mails each person their tasks that are not done and are overdue or due tomorrow, one message a person
 *               (D5's design, docs/design/demo/88-emails.js: "Tasks due and overdue"). Nothing goes to a person with
 *               none. The job_runs row (src/shared/jobs) keeps a second run the same day from sending anything again.
 *               When some messages could not be sent and none could, the job fails, so the next run tries again.
 *
 * Never a secret: a task carries none.
 */
const { register } = require('../../shared/jobs');
const mail = require('../../shared/mail');
const service = require('./tasks.service');
const { dueMail } = require('./tasks.mail');

async function due({ today, tx }) {
  const people = await service.dueByPerson(today, tx.connection);
  if (!people.length) return 'nothing due';
  let sent = 0;
  let unsent = 0;
  for (const { person, overdue, tomorrow } of people) {
    const r = await mail.send({ to: person.email, ...dueMail({ person, overdue, tomorrow }) });
    if (r.sent) sent += 1;
    else unsent += 1;
  }
  if (unsent && !sent) throw new Error(`${unsent} due-task ${unsent === 1 ? 'message' : 'messages'} could not be e-mailed`);
  const note = `${sent} ${sent === 1 ? 'message' : 'messages'} sent`;
  return unsent ? `${note}; ${unsent} not sent` : note;
}

register('tasks.due', due);

module.exports = { due };
