'use strict';

/*
 * The Settings page's group list: which settings each module shows, in what order, with a plain
 * label, a unit and the limits a value must stay within. A package that adds a setting adds its
 * seed row (INSERT IGNORE into `settings`) and one entry here, in its own group.
 *
 *   key      the settings.setting_key (<module>.<rule>, e.g. auth.lockout_attempts)
 *   label    plain English, as the page shows it
 *   unit     a key of LIMITS: 'minutes' | 'hours' | 'days' | 'count' | 'tries' | 'reveals'; or 'zone' for a time zone (an IANA
 *            name such as Africa/Lagos, checked against the zones Node knows; made with zoneItem)
 *   min,max  the whole numbers allowed (from LIMITS unless given; none for a zone)
 *   help     what the number does, in plain words (shown under the value and in the Edit dialog)
 *   after    (optional) atLeast or above: the key whose value this one must not be below or must exceed
 *
 * A group may also carry `legend`: a few plain sentences shown above its settings.
 * S0 seeds no setting: WP1 adds the sign-in group, WP2 the vault group's restore-drill age and the system group,
 * and so on.
 */
// reveals: the vault's hourly limit (WP6), shown as the demo writes it ("30 reveals")
const LIMITS = { minutes: [1, 1440], hours: [1, 720], days: [1, 3650], count: [1, 10000], tries: [1, 100], reveals: [1, 10000] };

const item = (key, label, unit, help, rule = {}) => ({ key, label, unit, min: LIMITS[unit][0], max: LIMITS[unit][1], help, ...rule });
const zoneItem = (key, label, help) => ({ key, label, unit: 'zone', help });

const GROUPS = [
  // WP1: the lockout after failed sign-ins (seeded by 002_accounts.sql)
  {
    key: 'auth',
    label: 'Sign-in',
    items: [
      item('auth.lockout_attempts', 'Wrong passwords before the account locks', 'tries',
        'After this many wrong passwords in a row the account locks for the time below.'),
      item('auth.lockout_minutes', 'Lockout lasts', 'minutes',
        'How long a locked account waits before it can try again. An administrator can unlock it sooner.'),
    ],
  },
  // WP2: the restore drill's warning age (D5; seeded by 003_lookups.sql). WP6: re-authentication, the reveal limit and
  // the rotation warning (seeded by 006_vault.sql), in the demo's order.
  {
    key: 'vault',
    label: 'Vault',
    items: [
      item('vault.reauth_minutes', 'Confirm your password again after', 'minutes',
        'Revealing a secret asks for your password or a 2FA code if you last confirmed longer ago than this.'),
      item('vault.reveals_per_hour', 'Reveals per person per hour', 'reveals',
        'More than this in an hour is refused.'),
      item('vault.rotation_days', 'Warn when a secret is older than', 'days',
        'Secrets not rotated for this long show an amber pill.'),
      item('vault.drill_days', 'Warn when the last restore drill is older than', 'days',
        'The Dashboard and the Restore Drill page warn the administrators when no drill is recorded within this time.'),
    ],
  },
  // WP4: the renewal reminders (seeded by 005_hosting.sql; the daily job hosting.renewals reads them). Two whole
  // numbers, the first above the second, for the demo's one "30 and 7 days before" row.
  {
    key: 'hosting',
    label: 'Hosting',
    items: [
      item('hosting.reminder_days', 'First renewal reminder', 'days',
        'Domains, hand-renewed SSL and servers are e-mailed to the administrators and the leads of the projects they serve this many days before they renew.',
        { above: 'hosting.reminder_days_final' }),
      item('hosting.reminder_days_final', 'Second renewal reminder', 'days',
        'The second reminder, this many days before. It is fewer days than the first.'),
    ],
  },
  // WP10: the time edit window (seeded by 009_time.sql; time.service reads it). D4: Settings group Time (31 days).
  {
    key: 'time',
    label: 'Time',
    items: [
      item('time.edit_days', 'Only an administrator changes time older than', 'days',
        'A time entry for a day longer ago than this is added, changed or deleted only by an administrator.'),
    ],
  },
  // WP2: the company's time zone (seeded by 003_lookups.sql); the printouts' footer prints its time in it
  {
    key: 'system',
    label: 'System',
    items: [
      zoneItem('system.time_zone', 'Time zone',
        'The company\'s time zone, as a name such as Africa/Lagos. The printouts\' footers show their time in it.'),
    ],
  },
];

module.exports = { GROUPS, LIMITS, item, zoneItem };
