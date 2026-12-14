'use strict';

/*
 * The hosting module's printouts (WP4), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printServerSheet(serverId, generatedBy)    D3's `server-sheet`: the server's facts, what runs here (decommissioned
 *                                              environments struck through) and the domains pointing here
 *   printRenewals(query, generatedBy)          D3's `renewals-report`: domains, hand-renewed SSL and servers due
 *                                              within ?within= days (90 by default; expired ones always), grouped by
 *                                              month, of the ?kinds= asked for (all by default); not paged
 *   environmentsSection(projectId)             the project sheet's environments section (projects.printouts.js)
 *
 * From the same service data as the screens. Never a secret: a server's credentials stay in the vault.
 */
const printouts = require('../../shared/printouts');
const settings = require('../../shared/settings');
const service = require('./hosting.service');

const stripScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');
const safeName = (s) => String(s || 'server').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'server';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function printServerSheet(serverId, generatedBy) {
  const s = await service.getServer(serverId);
  const projects = new Set(s.runs.map((e) => e.project.id));
  const data = {
    title: `Server Sheet: ${s.name}`,
    ref: `SRV-${s.id}`,
    generatedBy,
    orientation: 'portrait',
    subtitle: `${s.provider} | Printed ${await printouts.today()}`,
    facts: [
      { label: 'Name', value: s.name },
      { label: 'Provider', value: s.provider },
      { label: 'IP or Panel URL', value: s.address, kind: 'code' },
      { label: 'Operating System', value: s.os || '' },
      { label: 'Renewal Date', value: s.renewalDate || '', kind: 'date' },
      { label: 'Notes', value: s.notes || '' },
    ],
    runsNote: s.runs.length
      ? `${plural(s.runs.length, 'environment', 'environments')} of ${plural(projects.size, 'project', 'projects')}; decommissioned ones are listed struck through.`
      : 'No environment runs on this server.',
    runs: {
      columns: [
        { label: 'Project', key: 'project', kind: 'name', w: '24%' },
        { label: 'Environment', key: 'type', w: '14%' },
        { label: 'URL', key: 'url', w: '28%' },
        { label: 'Lifecycle', key: 'lifecycle', w: '12%' },
        { label: 'Last Deployed', key: 'at', kind: 'datetime', w: '22%' },
      ],
      rows: s.runs.map((e) => ({
        project: e.project.name,
        type: e.type.name,
        url: stripScheme(e.url),
        lifecycle: service.LIFECYCLE_LABEL[e.lifecycle],
        at: e.lastDeployment ? e.lastDeployment.deployedAt : '',
        struck: e.lifecycle === 'decommissioned',
      })),
      empty: 'Nothing runs here.',
    },
    domains: {
      columns: [
        { label: 'Domain', key: 'domain', kind: 'name', w: '30%' },
        { label: 'Registrar', key: 'registrar', w: '20%' },
        { label: 'Expiry', key: 'expiry', kind: 'date', w: '18%' },
        { label: 'Auto-Renew', key: 'auto', kind: 'yesno', w: '14%' },
        { label: 'SSL by Hand', key: 'ssl', kind: 'date', w: '18%' },
      ],
      rows: s.domains.map((d) => ({ domain: d.name, registrar: d.registrar, expiry: d.expiryDate, auto: d.autoRenew ? 'Yes' : 'No', ssl: d.sslExpiryDate || '' })),
      empty: 'No domain points here.',
    },
  };
  // the footer's time and the deployments' times are written in the company's time zone
  for (const row of data.runs.rows) if (row.at) row.at = await zonedTime(row.at);
  const buffer = await printouts.renderPdf('server-sheet', data);
  return { buffer, fileName: `OIS_server_${safeName(s.name)}.pdf` };
}

/** An ISO time as 'yyyy-mm-ddThh:mm' in the company's time zone (system.time_zone), as the templates print it. */
async function zonedTime(value) {
  const timeZone = await settings.get('system.time_zone');
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

async function printRenewals(query, generatedBy) {
  const { within, kinds, rows } = await service.renewalRows(query);
  const count = (fn) => String(rows.filter(fn).length);
  const table = [];
  let month = null;
  for (const r of rows) {
    const m = r.dueDate.slice(0, 7);
    if (m !== month) {
      month = m;
      table.push({ group: `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` });
    }
    table.push({
      date: r.dueDate,
      kind: r.kindLabel,
      name: r.name,
      who: r.who,
      auto: r.autoRenew === null ? '' : (r.autoRenew ? 'Yes' : 'No'),
      left: r.left.text,
      leftTone: r.left.tone,
      used: r.used ? plural(r.used, 'environment', 'environments') : 'Nothing',
    });
  }
  const [first, final] = await service.reminderDays();
  const data = {
    title: 'Renewals Report',
    generatedBy,
    orientation: 'portrait',
    subtitle: `Domains, hand-renewed SSL and servers due, by date | Printed ${await printouts.today()}`,
    filters: [
      { label: 'Due within', value: `${within} ${within === 1 ? 'day' : 'days'}` },
      { label: 'Kinds', value: kinds.map((k) => ({ domain: 'Domains', ssl: 'SSL', server: 'Servers' }[k])).join(', ') },
    ],
    summary: [
      { label: 'Expired', value: count((r) => r.days < 0), tone: 'bad' },
      { label: 'Within 7 Days', value: count((r) => r.days >= 0 && r.days <= 7), tone: 'bad' },
      { label: 'Within 30 Days', value: count((r) => r.days > 7 && r.days <= 30), tone: 'warn' },
      { label: 'In All', value: String(rows.length) },
    ],
    table: {
      columns: [
        { label: 'Due', key: 'date', kind: 'date', w: '13%' },
        { label: 'What', key: 'kind', w: '14%' },
        { label: 'Name', key: 'name', kind: 'name', w: '22%' },
        { label: 'Registrar or Provider', key: 'who', w: '15%' },
        { label: 'Auto', key: 'auto', kind: 'ctr', w: '7%' },
        { label: 'Time Left', key: 'left', w: '13%' },
        { label: 'Used By', key: 'used', w: '16%' },
      ],
      rows: table,
      empty: 'Nothing is due in this time.',
    },
    note: `Reminders are e-mailed to the administrators and the leads of the projects concerned ${final ? `${first} and ${final}` : first} days before each date. Renewing by hand: update the date in the app afterwards.`,
  };
  const buffer = await printouts.renderPdf('renewals-report', data);
  return { buffer, fileName: 'OIS_renewals.pdf' };
}

/** The project sheet's environments section (D3's columns), each with its last deployment. */
async function environmentsSection(projectId) {
  const envs = await service.sheetEnvironments(projectId);
  const rows = [];
  for (const e of envs) {
    rows.push({
      type: e.type.name,
      url: stripScheme(e.url),
      server: e.server.name,
      lifecycle: service.LIFECYCLE_LABEL[e.lifecycle],
      version: e.lastDeployment ? e.lastDeployment.version : '',
      at: e.lastDeployment ? await zonedTime(e.lastDeployment.deployedAt) : '',
      struck: e.lifecycle === 'decommissioned',
    });
  }
  return rows;
}

module.exports = { printServerSheet, printRenewals, environmentsSection };
