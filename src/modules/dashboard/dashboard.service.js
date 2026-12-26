'use strict';

/*
 * The dashboard (WP12; docs/design/README.md, The dashboard): the figures of its tiles and the few rows of its lists. Each
 * is counted by the module that owns it, with the same filters as the list its tile opens, so the two never disagree;
 * there is no SQL here.
 *
 * A figure is left out of the answer when the person may not open what it counts, and it is then never read.
 * `administrators` is for full-access roles only: secrets not rotated, the restore drill, time not invoiced, money owed.
 * Amounts are whole minor units. Never a secret: a count and a date, no label.
 */
const printouts = require('../../shared/printouts');
const projects = require('../projects/projects.service');
const hosting = require('../hosting/hosting.service');
const tasks = require('../tasks/tasks.service');
const sprints = require('../sprints/sprints.service');
const time = require('../time/time.service');
const billing = require('../billing/billing.service');
const vault = require('../vault/vault.service');
const vaultOperations = require('../vault/vault.operations');

// the lists' rows, as the demo draws them; each list's button opens the rest
const ROWS = 4;

/** Awaits an object of promises (and plain values) at once. */
async function all(parts) {
  const values = await Promise.all(Object.values(parts));
  return Object.fromEntries(Object.keys(parts).map((k, i) => [k, values[i]]));
}

async function projectFigures() {
  return all({ active: projects.count({ filter: 'active' }), total: projects.count() });
}

/** What renews within 30 days or has expired, of the kinds whose list the person may open. */
async function renewalFigures(ctx) {
  const kinds = [...(ctx.can('hosting.domains', 'view') ? ['domain', 'ssl'] : []), ...(ctx.can('hosting.servers', 'view') ? ['server'] : [])];
  const rows = await hosting.renewalsDue(kinds);
  return {
    count: rows.length,
    items: rows.slice(0, ROWS).map((r) => ({ kind: r.kind, kindLabel: r.kindLabel, id: r.id, name: r.name, dueDate: r.dueDate })),
  };
}

/** My open tasks with a due date, soonest first, overdue ones included. */
async function taskFigures(ctx) {
  const { counts, soonest } = await all({ counts: tasks.myCounts(ctx), soonest: tasks.list({ mine: '1', pageSize: ROWS }, ctx) });
  return { ...counts, items: soonest.items.filter((t) => t.dueDate) };
}

async function hourFigures(ctx) {
  const { totals } = await time.mine({}, ctx);
  return { minutes: totals.minutes, billable: totals.billable };
}

async function administratorFigures(ctx) {
  const { rotation, drill, unbilled, owed } = await all({
    rotation: vault.rotationCount(), drill: vaultOperations.status(ctx), unbilled: time.unbilledTotals(), owed: billing.owed(),
  });
  return {
    rotation,
    drill: { on: drill.lastDrill ? drill.lastDrill.drilledOn : null, ageDays: drill.ageDays, overdue: drill.overdue },
    unbilled: { minutes: unbilled.minutes, entries: unbilled.entries },
    ...owed,
  };
}

/** ctx: { userId, fullAccess, can(screen, action) } */
async function getSummary(ctx) {
  const sees = (screen) => ctx.can(screen, 'view');
  const parts = { today: printouts.todayIso() };
  if (sees('projects.list')) parts.projects = projectFigures();
  if (sees('hosting.domains') || sees('hosting.servers')) parts.renewals = renewalFigures(ctx);
  if (sees('projects.list') && sees('projects.environments')) parts.deployments = hosting.recentDeployments(projects.deployedSince(), ROWS);
  if (sees('tasks.list')) parts.tasks = taskFigures(ctx);
  if (sees('sprints.backlog')) parts.sprints = sprints.mine(ctx);
  if (sees('time.mine')) parts.hours = hourFigures(ctx);
  if (ctx.fullAccess) parts.administrators = administratorFigures(ctx);
  return all(parts);
}

module.exports = { getSummary };
