'use strict';

/*
 * The Settings page's group list: which settings each module shows, in what order, with a plain
 * label, a unit and the limits a value must stay within. A package that adds a setting adds its
 * seed row (INSERT IGNORE into `settings`) and one entry here, in its own group.
 *
 *   key      the settings.setting_key (<module>.<rule>, e.g. auth.lockout_attempts)
 *   label    plain English, as the page shows it
 *   unit     a key of LIMITS: 'minutes' | 'hours' | 'days' | 'count' | 'tries'
 *   min,max  the whole numbers allowed (from LIMITS unless given)
 *   help     what the number does, in plain words (shown under the value and in the Edit dialog)
 *   after    (optional) atLeast or above: the key whose value this one must not be below or must exceed
 *
 * A group may also carry `legend`: a few plain sentences shown above its settings.
 * S0 seeds no setting: WP1 adds the sign-in group, WP2 the system group, and so on.
 */
const LIMITS = { minutes: [1, 1440], hours: [1, 720], days: [1, 3650], count: [1, 10000], tries: [1, 100] };

const item = (key, label, unit, help, rule = {}) => ({ key, label, unit, min: LIMITS[unit][0], max: LIMITS[unit][1], help, ...rule });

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
];

module.exports = { GROUPS, LIMITS, item };
