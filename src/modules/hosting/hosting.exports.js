'use strict';

/*
 * The hosting module's exports (WP12; shared/exports.js): Servers, Domains and one project's Environments, each with its
 * page's search and filters, every row. A server's credentials are in the vault and never here.
 */
const { exporter, yesNo } = require('../../shared/exports');
const printouts = require('../../shared/printouts');
const service = require('./hosting.service');

const exportServers = exporter(async (query) => ({
  name: 'servers',
  sheet: 'Servers',
  columns: [
    { key: 'name', header: 'Name', width: 26 },
    { key: 'provider', header: 'Provider', width: 22 },
    { key: 'address', header: 'IP or Panel URL', width: 34 },
    { key: 'os', header: 'Operating System', width: 22 },
    { key: 'renewalDate', header: 'Renewal Date', kind: 'date' },
    { key: 'notes', header: 'Notes', width: 50 },
  ],
  rows: await service.exportServerList(query),
}));

const exportDomains = exporter(async (query) => ({
  name: 'domains',
  sheet: 'Domains',
  columns: [
    { key: 'name', header: 'Domain', width: 30 },
    { key: 'registrar', header: 'Registrar', width: 20 },
    { key: 'expiryDate', header: 'Expiry', kind: 'date' },
    { key: 'auto', header: 'Auto-Renew', width: 12 },
    { key: 'sslExpiryDate', header: 'SSL Expiry', kind: 'date' },
    { key: 'environments', header: 'Environments', width: 60 },
  ],
  rows: (await service.exportDomainList(query)).map((d) => ({ ...d, auto: yesNo(d.autoRenew), environments: d.environments.join(', ') })),
}));

const exportEnvironments = exporter(async (_query, projectId, ctx) => {
  const rows = [];
  for (const e of await service.exportEnvironmentList(projectId, ctx)) {
    rows.push({
      project: e.project.name,
      type: e.type.name,
      url: e.url,
      server: e.server.name,
      lifecycle: service.LIFECYCLE_LABEL[e.lifecycle],
      last: e.lastDeployment ? await printouts.zoned(new Date(e.lastDeployment.deployedAt)) : null,
    });
  }
  return {
    name: 'environments',
    sheet: 'Environments',
    columns: [
      { key: 'project', header: 'Project', width: 30 },
      { key: 'type', header: 'Type', width: 16 },
      { key: 'url', header: 'URL', width: 44 },
      { key: 'server', header: 'Server', width: 24 },
      { key: 'lifecycle', header: 'Lifecycle', width: 16 },
      { key: 'last', header: 'Last Deployment', kind: 'datetime' },
    ],
    rows,
  };
});

module.exports = { exportServers, exportDomains, exportEnvironments };
