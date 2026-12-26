'use strict';

/*
 * What billing's two services share (WP11): reading ids, dates and text from a request, the billing settings, and the rule
 * that prices time.
 *
 *   config(conn)                 { currency, taxBp, paymentDays, prefix, defaultRate, company, payment } from the settings
 *   pickRate(rates, entry, d)    the hourly rate (minor units) of a time entry: the most specific one valid on its date.
 *                                The person's on the project, then the project's, then the client's, then the default (d);
 *                                null when there is none. `rates` come newest first (repo.ratesOf).
 */
const settings = require('../../shared/settings');
const { AppError } = require('../../shared/errors');
const money = require('./billing.money');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 && String(n) === String(v).trim() ? n : null;
};
const dmy = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');
const hm = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
const hoursText = (minutes) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

function realDate(s) {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A date from a request: YYYY-MM-DD, or an error under `name`. */
function dateOf(value, name, errors, missing = 'Enter the date.') {
  const s = String(value ?? '').trim();
  if (!s) { errors[name] = missing; return null; }
  if (!realDate(s)) { errors[name] = 'Enter a real date (dd/mm/yyyy).'; return null; }
  return s;
}

/** An amount above zero from a request, in minor units, or an error under `name`. */
function amountOf(value, name, errors) {
  const minor = money.toMinor(value);
  if (minor === null) errors[name] = 'Enter an amount with at most two decimals, such as 1,250.50.';
  else if (minor <= 0) errors[name] = 'Enter an amount above zero.';
  else return minor;
  return null;
}

async function config(conn = null) {
  const all = Object.fromEntries((await settings.list('billing.', conn)).map((r) => [r.key, String(r.value).trim()]));
  const bad = (key, what) => new AppError(500, 'SETTING_INVALID', `The setting ${key} must be ${what}. Set it on the Settings page.`);
  const need = (key) => {
    if (all[key] === undefined) throw new AppError(500, 'SETTING_INVALID', `The setting ${key} is missing. Run the seeds (npm run seed).`);
    return all[key];
  };
  const currency = need('billing.currency');
  if (!/^[A-Z]{3}$/.test(currency)) throw bad('billing.currency', 'a three-letter code');
  const taxBp = money.toMinor(need('billing.tax_rate'));
  if (taxBp === null || taxBp > 10000) throw bad('billing.tax_rate', 'a percentage from 0 to 100');
  if (!/^\d+$/.test(need('billing.payment_days'))) throw bad('billing.payment_days', 'a whole number');
  if (!need('billing.invoice_prefix')) throw bad('billing.invoice_prefix', 'filled in');
  const rate = need('billing.default_rate');
  const defaultRate = rate ? money.toMinor(rate) : null;
  if (rate && !defaultRate) throw bad('billing.default_rate', 'an amount above zero, or empty');
  return {
    currency,
    taxBp,
    paymentDays: Number(all['billing.payment_days']),
    prefix: all['billing.invoice_prefix'],
    defaultRate,
    company: need('billing.company_details'),
    payment: need('billing.payment_details'),
  };
}

function pickRate(rates, entry, defaultRate = null) {
  const same = (a, b) => Number(a) === Number(b);
  const valid = rates.filter((r) => r.valid_from <= entry.work_date);
  const hit = valid.find((r) => r.project_id && r.user_id && same(r.project_id, entry.project_id) && same(r.user_id, entry.user_id))
    || valid.find((r) => r.project_id && !r.user_id && same(r.project_id, entry.project_id))
    || valid.find((r) => r.client_id && same(r.client_id, entry.client_id));
  return hit ? Number(hit.rate) : defaultRate;
}

module.exports = { text, idOf, dmy, hm, hoursText, realDate, addDays, dateOf, amountOf, config, pickRate };
