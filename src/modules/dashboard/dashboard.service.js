'use strict';

/*
 * The dashboard (WP12, redesigned by D6; docs/design/README.md, The dashboard): the figures of its tiles and cards and the few rows of its lists. Each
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

// the lists' rows, as the demo draws them; each list's View All opens the rest
const ROWS = 5;

/** Awaits an object of promises (and plain values) at once. */
async function all(parts) {
  const values = await Promise.all(Object.values(parts));
  return Object.fromEntries(Object.keys(parts).map((k, i) => [k, values[i]]));
}

async function projectFigures() {
  return all({ active: projects.count({ filter: 'active' }), total: projects.count() });
}

/** The completed projects, and those completed this year. */
async function doneFigures() {
  const year = Number((await printouts.todayIso()).slice(0, 4));
  return all({ count: projects.worksDoneCount(), year, thisYear: projects.worksDoneCount({ year }) });
}

/** What renews within 30 days or has expired, of the kinds whose list the person may open. */
async function renewalFigures(ctx) {
  const kinds = [...(ctx.can('hosting.domains', 'view') ? ['domain', 'ssl'] : []), ...(ctx.can('hosting.servers', 'view') ? ['server'] : [])];
  const rows = await hosting.renewalsDue(kinds);
  return {
    count: rows.length,
    expired: rows.filter((r) => r.days < 0).length,
    items: rows.slice(0, ROWS).map((r) => ({ kind: r.kind, kindLabel: r.kindLabel, id: r.id, name: r.name, dueDate: r.dueDate })),
  };
}

/** My active sprints (an administrator's are every project's): how many, and the days until the next one ends. */
async function sprintFigures(ctx) {
  const active = await sprints.mine(ctx);
  return { count: active.length, nextEndsIn: active.length ? Math.min(...active.map((s) => s.daysLeft)) : null };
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
  if (sees('projects.works-done')) parts.worksDone = doneFigures();
  if (sees('hosting.domains') || sees('hosting.servers')) parts.renewals = renewalFigures(ctx);
  if (sees('projects.list') && sees('projects.environments')) parts.deployments = hosting.recentDeployments(projects.deployedSince(), ROWS);
  if (sees('tasks.list')) parts.tasks = tasks.myCounts(ctx);
  if (sees('sprints.backlog')) parts.sprints = sprintFigures(ctx);
  if (sees('time.mine')) parts.hours = hourFigures(ctx);
  if (ctx.fullAccess) parts.administrators = administratorFigures(ctx);
  return all(parts);
}

module.exports = { getSummary };
