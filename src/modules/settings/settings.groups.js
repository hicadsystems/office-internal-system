'use strict';

/*
 * The Settings page's group list: which settings each module shows, in what order, with a plain
 * label, a unit and the limits a value must stay within. A package that adds a setting adds its
 * seed row (INSERT IGNORE into `settings`) and one entry here, in its own group.
 *
 *   key      the settings.setting_key (<module>.<rule>, e.g. auth.lockout_attempts)
 *   label    plain English, as the page shows it
 *   unit     a key of LIMITS: 'minutes' | 'hours' | 'days' | 'count'
 *   min,max  the whole numbers allowed (from LIMITS unless given)
 *   help     what the number does, in plain words (shown under the value and in the Edit dialog)
 *   after    (optional) atLeast or above: the key whose value this one must not be below or must exceed
 *
 * A group may also carry `legend`: a few plain sentences shown above its settings.
 * S0 seeds no setting: WP1 adds the sign-in group, WP2 the system group, and so on.
 */
const LIMITS = { minutes: [1, 1440], hours: [1, 720], days: [1, 3650], count: [1, 10000] };

// eslint-disable-next-line no-unused-vars
const item = (key, label, unit, help, rule = {}) => ({ key, label, unit, min: LIMITS[unit][0], max: LIMITS[unit][1], help, ...rule });

const GROUPS = [];

module.exports = { GROUPS, LIMITS, item };
