'use strict';

/*
 * The projects module's printouts (WP3), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printSheet(projectId, ctx, generatedBy)       D3's `project-sheet`: the record's facts (with Tasks Open, WP8), members,
 *                                                 repos, stack, environments (each with its last deployment; WP4) and links
 *   printWorksDone(query, generatedBy)            D3's `works-done-report`: the Works Done list the filters match,
 *                                                 not paged, grouped by year (422 TOO_MANY_LINES over 3,000)
 *
 * Both from the same service data as the screens. Never a secret (secrets stay in the vault), and no logo for now
 * (owner decision 4, 10/12/2026: the printout designs are frozen).
 */
const printouts = require('../../shared/printouts');
const service = require('./projects.service');
const { environmentsSection } = require('../hosting/hosting.printouts');
const tasks = require('../tasks/tasks.service');

const CATEGORY_GROUPS = [['frontend', 'Frontend'], ['backend', 'Backend'], ['database', 'Database'], ['hosting', 'Hosting']];
const stripScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');
const safeName = (s) => String(s || 'project').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'project';

async function printSheet(projectId, ctx, generatedBy) {
  const p = await service.sheetData(projectId, ctx);
  const leads = p.members.filter((m) => m.role === 'lead').map((m) => m.fullName);
  const data = {
    title: `Project Sheet: ${p.name}`,
    ref: p.taskPrefix || undefined,
    generatedBy,
    orientation: 'portrait',
    subtitle: `${p.client ? `${p.client.name} | ` : ''}Printed ${await printouts.today()}`,
    facts: [
      { label: 'Client', value: p.client ? p.client.name : '' },
      { label: 'Status', value: `${p.status.name} (${p.statusCategoryLabel})` },
      { label: 'Project Type', value: p.type ? p.type.name : '' },
      { label: 'Engagement', value: p.engagement ? p.engagement.name : '' },
      { label: leads.length > 1 ? 'Leads' : 'Lead', value: leads.join(', ') },
      { label: 'Task Key Prefix', value: p.taskPrefix || '', kind: 'code' },
      { label: 'Start Date', value: p.startDate || '', kind: 'date' },
      { label: 'End Date', value: p.endDate || '', kind: 'date' },
      { label: 'Completed On', value: p.completedOn || '', kind: 'date' },
      // WP8: the tasks of the project that are not done
      { label: 'Tasks Open', value: p.taskPrefix ? String(await tasks.openCount(p.id)) : '' },
    ],
    description: p.description || '',
    members: {
      columns: [
        { label: 'Name', key: 'name', kind: 'name', w: '40%' },
        { label: 'Username', key: 'username', w: '30%' },
        { label: 'Project Role', key: 'role', w: '30%' },
      ],
      rows: p.members.map((m) => ({ name: m.fullName, username: m.username, role: m.role === 'lead' ? 'Lead' : 'Member' })),
      empty: 'No members yet.',
    },
    repos: {
      columns: [
        { label: 'Label', key: 'label', kind: 'name', w: '20%' },
        { label: 'URL', key: 'url', w: '46%' },
        { label: 'Provider', key: 'provider', w: '12%' },
        { label: 'Branch', key: 'branch', kind: 'code', w: '12%' },
        { label: 'Primary', key: 'primary', kind: 'yesno', w: '10%' },
      ],
      rows: p.repos.map((r) => ({ label: r.label, url: stripScheme(r.url), provider: r.provider, branch: r.defaultBranch || '', primary: r.isPrimary ? 'Yes' : 'No' })),
      empty: 'No repos yet.',
    },
    stack: CATEGORY_GROUPS.map(([key, label]) => ({ category: label, items: p.stack.filter((s) => s.category === key).map((s) => s.name) })),
    // the environments, each with its last deployment (WP4: src/modules/hosting/hosting.printouts.js)
    environments: {
      columns: [
        { label: 'Environment', key: 'type', kind: 'name', w: '14%' },
        { label: 'URL', key: 'url', w: '28%' },
        { label: 'Server', key: 'server', w: '14%' },
        { label: 'Lifecycle', key: 'lifecycle', w: '12%' },
        { label: 'Last Deployment', key: 'version', w: '18%' },
        { label: 'Deployed', key: 'at', kind: 'datetime', w: '14%' },
      ],
      rows: await environmentsSection(p.id),
      empty: 'No environments recorded yet.',
    },
    links: {
      columns: [
        { label: 'Relation', key: 'rel', w: '20%' },
        { label: 'Project', key: 'project', kind: 'name', w: '30%' },
        { label: 'Notes', key: 'notes', w: '50%' },
      ],
      rows: p.links.map((l) => ({ rel: l.label, project: l.project.name, notes: l.notes || '' })),
      empty: 'No linked projects.',
    },
  };
  const buffer = await printouts.renderPdf('project-sheet', data);
  return { buffer, fileName: `OIS_project_${safeName(p.taskPrefix || p.name)}.pdf` };
}

async function printWorksDone(query, generatedBy) {
  const { filters, names, items } = await service.worksDoneRows(query);
  const clients = new Set(items.map((p) => (p.client ? p.client.id : null)).filter(Boolean));
  const byType = new Map();
  items.forEach((p) => { const t = p.type ? p.type.name : 'No Type'; byType.set(t, (byType.get(t) || 0) + 1); });

  // grouped by the year of completion, newest first (the list's order)
  const rows = [];
  let year = null;
  for (const p of items) {
    const y = p.completedOn ? p.completedOn.slice(0, 4) : '';
    if (y !== year) {
      year = y;
      const n = items.filter((x) => (x.completedOn ? x.completedOn.slice(0, 4) : '') === y).length;
      rows.push({ group: `${y || 'No date'} · ${n} ${n === 1 ? 'project' : 'projects'}` });
    }
    rows.push({
      project: p.name,
      client: p.client ? p.client.name : '',
      type: p.type ? p.type.name : '',
      engagement: p.engagement ? p.engagement.name : '',
      started: p.startDate || '',
      completed: p.completedOn || '',
      lead: p.leads.map((l) => l.fullName).join(', '),
    });
  }

  const data = {
    title: 'Works Done',
    generatedBy,
    orientation: 'landscape',
    subtitle: `Completed projects, newest first | Printed ${await printouts.today()}`,
    filters: [
      { label: 'Year', value: filters.year ? String(filters.year) : '' },
      { label: 'Client', value: names.client || '' },
      { label: 'Type', value: names.type || '' },
      ...(filters.q ? [{ label: 'Search', value: filters.q }] : []),
    ],
    summary: [
      { label: 'Projects', value: String(items.length) },
      { label: 'Clients', value: String(clients.size) },
      ...[...byType.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3)
        .map(([t, n]) => ({ label: t, value: String(n) })),
    ],
    table: {
      columns: [
        { label: 'No', kind: 'index', w: '5%' },
        { label: 'Project', key: 'project', kind: 'name', w: '22%' },
        { label: 'Client', key: 'client', w: '18%' },
        { label: 'Type', key: 'type', w: '13%' },
        { label: 'Engagement', key: 'engagement', w: '11%' },
        { label: 'Started', key: 'started', kind: 'date', w: '10%' },
        { label: 'Completed', key: 'completed', kind: 'date', w: '10%' },
        { label: 'Lead', key: 'lead', w: '11%' },
      ],
      rows,
      empty: 'No completed projects match these filters.',
    },
    note: 'Cancelled projects and legacy stubs are not works done and are left out.',
  };
  const buffer = await printouts.renderPdf('works-done-report', data, { landscape: true });
  return { buffer, fileName: 'OIS_works_done.pdf' };
}

module.exports = { printSheet, printWorksDone };
