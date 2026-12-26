'use strict';

/*
 * Money (WP11; CONVENTIONS.md, Sprints, time and billing): whole minor units (integers) in JavaScript, never a float,
 * and DECIMAL(14,2) in the database. The repo reads an amount as minor units (it casts in SQL) and writes the text
 * toDecimal gives; nothing in between divides or multiplies by a fraction.
 *
 *   toMinor('1,250.50')         125050: a typed amount, at most two decimals; null when it is not one
 *   toDecimal(125050)           '1250.50', for a DECIMAL column
 *   amountFor(minutes, rate)    minutes × the hourly rate ÷ 60, rounded once, half up
 *   taxOn(subtotal, rateBp)     subtotal × the rate (basis points: 750 is 7.5%), rounded once, half up
 *   format(125050, 'NGN')       'NGN 1,250.50'
 *   percent(750)                '7.5'
 *
 * The products go through BigInt, so a large rate times many minutes stays exact.
 */

// the largest DECIMAL(14,2): 999,999,999,999.99
const MAX_MINOR = 99999999999999;

function toMinor(value) {
  const m = /^(\d{1,3}(?:,\d{3})+|\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
  if (!m) return null;
  const minor = Number(m[1].replace(/,/g, '')) * 100 + Number((m[2] || '').padEnd(2, '0'));
  return minor <= MAX_MINOR ? minor : null;
}

function toDecimal(minor) {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new Error(`Not an amount in whole minor units: ${minor}`);
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
}

const amountFor = (minutes, rateMinor) => Number((BigInt(minutes) * BigInt(rateMinor) + 30n) / 60n);
const taxOn = (subtotal, rateBp) => Number((BigInt(subtotal) * BigInt(rateBp) + 5000n) / 10000n);

function format(minor, currency) {
  const a = Math.abs(minor);
  return `${currency} ${minor < 0 ? '-' : ''}${Math.floor(a / 100).toLocaleString('en-GB')}.${String(a % 100).padStart(2, '0')}`;
}

const percent = (bp) => `${Math.floor(bp / 100)}${bp % 100 ? `.${String(bp % 100).padStart(2, '0').replace(/0$/, '')}` : ''}`;

module.exports = { MAX_MINOR, toMinor, toDecimal, amountFor, taxOn, format, percent };
