'use strict';

/*
 * The projects module's exports (WP12; shared/exports.js): Projects, Works Done and Clients, each with its page's search
 * and filters, every row. The columns are the demo's (docs/design/demo/27-exports.js).
 */
const { exporter } = require('../../shared/exports');
const service = require('./projects.service');
const clients = require('./projects.clients');

const nameOf = (x) => (x ? x.name : '');

const exportProjects = exporter(async (query) => ({
  name: 'projects',
  sheet: 'Projects',
  columns: [
    { key: 'name', header: 'Name', width: 34 },
    { key: 'client', header: 'Client', width: 30 },
    { key: 'type', header: 'Type', width: 20 },
    { key: 'engagement', header: 'Engagement', width: 20 },
    { key: 'status', header: 'Status', width: 16 },
    { key: 'lead', header: 'Lead', width: 28 },
    { key: 'start', header: 'Start Date', kind: 'date' },
    { key: 'end', header: 'End Date', kind: 'date' },
  ],
  rows: (await service.exportList(query)).map((p) => ({
    name: p.name,
    client: nameOf(p.client),
    type: nameOf(p.type),
    engagement: nameOf(p.engagement),
    status: p.status.name,
    lead: p.leads.map((l) => l.fullName).join(', '),
    start: p.startDate,
    end: p.endDate,
  })),
}));

const exportWorksDone = exporter(async (query) => ({
  name: 'works_done',
  sheet: 'Works Done',
  columns: [
    { key: 'name', header: 'Name', width: 34 },
    { key: 'client', header: 'Client', width: 30 },
    { key: 'type', header: 'Type', width: 20 },
    { key: 'completed', header: 'Completed', kind: 'date' },
    { key: 'description', header: 'Description', width: 60 },
  ],
  rows: (await service.exportWorksDone(query)).map((p) => ({
    name: p.name, client: nameOf(p.client), type: nameOf(p.type), completed: p.completedOn, description: p.description,
  })),
}));

const exportClients = exporter(async (query) => ({
  name: 'clients',
  sheet: 'Clients',
  columns: [
    { key: 'name', header: 'Name', width: 34 },
    { key: 'notes', header: 'Notes', width: 50 },
    { key: 'contact', header: 'Main Contact', width: 28 },
    { key: 'projects', header: 'Projects', width: 10 },
  ],
  rows: (await clients.exportList(query)).map((c) => ({ name: c.name, notes: c.notes, contact: nameOf(c.mainContact), projects: c.projectCount })),
}));

module.exports = { exportProjects, exportWorksDone, exportClients };
