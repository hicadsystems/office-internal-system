'use strict';

/*
 * Unit tests of billing's money and rate rules (src/modules/billing/billing.money.js, billing.common.js pickRate; WP11): whole
 * minor units, each rounding once and half up, the most specific rate valid on the day. No database is needed.
 *
 *   node --test tests/unit/billing-money.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const money = require('../../src/modules/billing/billing.money');
const { pickRate } = require('../../src/modules/billing/billing.common');

test('typed amounts become minor units, or nothing', () => {
  for (const [typed, minor] of [['0.1', 10], ['1250', 125000], ['1,250.50', 125050], ['1.005', null], ['1e3', null], ['-1', null], ['', null], ['12,34', null], ['.5', null], ['999999999999.99', money.MAX_MINOR]]) {
    assert.equal(money.toMinor(typed), minor, typed);
  }
});

test('an amount goes to the database and back unchanged', () => {
  for (const minor of [0, 1, 10, 99, 100, 29, 57, 1999, money.MAX_MINOR]) assert.equal(money.toMinor(money.toDecimal(minor)), minor);
  assert.throws(() => money.toDecimal(1.5));
});

test('minutes at a rate round once, half up', () => {
  assert.equal(money.amountFor(7, 33333), 3889); // 3888.85
  assert.equal(money.amountFor(50, 33333), 27778); // 27777.5
  assert.equal(money.amountFor(1, 29), 0); // 0.483
  assert.equal(money.amountFor(1, 30), 1); // 0.5
  assert.equal(money.amountFor(60, 3200000), 3200000);
  assert.equal(money.amountFor(100001, 9999999999), 16666833331667); // 16666833331666.65: past what a double's product holds
});

test('the tax rounds once, half up', () => {
  assert.equal(money.taxOn(100, 750), 8); // 7.5
  assert.equal(money.taxOn(99, 750), 7); // 7.425
  assert.equal(money.taxOn(123456, 0), 0);
  assert.equal(money.percent(750), '7.5');
  assert.equal(money.percent(1005), '10.05');
  assert.equal(money.percent(0), '0');
});

test('the most specific rate valid on the day', () => {
  // newest first, as repo.ratesOf gives them
  const rates = [
    { project_id: 1, user_id: 7, rate: 400, valid_from: '2026-06-01' },
    { project_id: 1, user_id: null, rate: 300, valid_from: '2026-03-01' },
    { client_id: 5, rate: 200, valid_from: '2026-02-01' },
    { client_id: 5, rate: 100, valid_from: '2026-01-01' },
  ];
  const at = (day, who = 7, project = 1) => pickRate(rates, { user_id: who, project_id: project, client_id: 5, work_date: day }, null);
  assert.equal(at('2026-06-01'), 400);
  assert.equal(at('2026-05-31'), 300); // the person's has not started
  assert.equal(at('2026-06-01', 8), 300); // another person
  assert.equal(at('2026-06-01', 7, 2), 200); // another project
  assert.equal(at('2026-01-31'), 100); // the rate the newer one ended
  assert.equal(at('2025-12-31'), null);
  assert.equal(pickRate(rates, { user_id: 7, project_id: 1, client_id: 5, work_date: '2025-12-31' }, 50), 50); // the default
});
