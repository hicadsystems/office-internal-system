'use strict';

/*
 * /api/hosting (WP4). Every route after requireAuth carries its privilege; the record rules (who adds an environment,
 * who logs a deployment) are the service's. Fixed paths come before `/:id`.
 *
 *   GET    /servers                          ?q=&filter=due30&page=   10 a page                          (hosting.servers view)
 *   GET    /servers/export                   ?format=xlsx|csv and the same filters: every row (WP12)     (hosting.servers view)
 *   GET    /servers/choices                  the environment dialog's Server list              (projects.environments add|edit, or hosting.servers view)
 *   POST   /servers                          New Server                                                    (hosting.servers add)
 *   GET    /servers/:id                      the record: details, What Runs Here, the domains pointing here (hosting.servers view)
 *   PUT    /servers/:id                      Edit Server                                                   (hosting.servers edit)
 *   DELETE /servers/:id                      refused while an environment names it                         (hosting.servers delete)
 *   GET    /servers/:id/print                the server sheet (PDF)                                        (hosting.servers view)
 *   GET    /renewals/print                   ?within=&kinds=   the renewals report (PDF), not paged        (hosting.servers or hosting.domains view)
 *   GET    /domains                          ?q=&due=7|30|past&filter=due30&page=   soonest first, 10 a page   (hosting.domains view)
 *   GET    /domains/export                   ?format= and the same filters: every row (WP12)             (hosting.domains view)
 *   GET    /domains/environment-choices      the environments a domain may serve                           (hosting.domains add|edit)
 *   POST   /domains                          New Domain                                                    (hosting.domains add)
 *   GET    /domains/:id                      the domain and its linked environments                        (hosting.domains view)
 *   PUT    /domains/:id                      Edit Domain                                                   (hosting.domains edit)
 *   POST   /domains/:id/renew                Mark Renewed: the expiry moves on a year                      (hosting.domains edit)
 *   DELETE /domains/:id                      the domain's record (not the domain at its registrar)         (hosting.domains delete)
 *   GET    /projects/:projectId/environments ?page=   10 a page, each with its last deployment and history (projects.environments view)
 *   GET    /projects/:projectId/environments/export   ?format=   every environment (WP12)               (projects.environments view)
 *   POST   /projects/:projectId/environments Add Environment (an administrator or a lead)                  (projects.environments add)
 *   GET    /environments/:id                 one environment                                               (projects.environments view)
 *   PUT    /environments/:id                 Edit (and decommission) an environment (an administrator or a lead) (projects.environments edit)
 *   GET    /environments/:id/deployments     ?page=   its history, newest first, 10 a page                 (projects.environments view)
 *   POST   /environments/:id/deployments     Log Deployment (a member, a lead or an administrator)         (hosting.deployments add)
 *
 * Deployments are append-only: there is no PUT or DELETE for one.
 */
const express = require('express');
const service = require('./hosting.service');
const { printServerSheet, printRenewals } = require('./hosting.printouts');
const { exportServers, exportDomains, exportEnvironments } = require('./hosting.exports');
const { sendExport } = require('../../shared/exports');
const { contextOf } = require('../projects/projects.service');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege, requireAnyPrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const ctx = (req) => contextOf(req);
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages } });
// Express 5: req.query values may be arrays; the services read strings
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

const SERVERS = (action) => requirePrivilege('hosting.servers', action);
const DOMAINS = (action) => requirePrivilege('hosting.domains', action);
const ENVS = (action) => requirePrivilege('projects.environments', action);

// ---- servers
router.get('/servers', SERVERS('view'), async (req, res) => list(res, await service.listServers(query(req))));
router.get('/servers/export', SERVERS('view'), async (req, res) => sendExport(res, await exportServers(query(req))));
router.get('/servers/choices', requireAnyPrivilege([['projects.environments', 'add'], ['projects.environments', 'edit'], ['hosting.servers', 'view']]), async (_req, res) => {
  res.json({ data: await service.serverChoices() });
});
router.post('/servers', SERVERS('add'), async (req, res) => res.status(201).json({ data: await service.createServer(req.body || {}, ctx(req)) }));
router.get('/servers/:id', SERVERS('view'), async (req, res) => res.json({ data: await service.getServer(req.params.id) }));
router.put('/servers/:id', SERVERS('edit'), async (req, res) => res.json({ data: await service.updateServer(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/servers/:id', SERVERS('delete'), async (req, res) => res.json({ data: await service.removeServer(req.params.id, ctx(req)) }));
router.get('/servers/:id/print', SERVERS('view'), async (req, res) => sendPdf(res, await printServerSheet(req.params.id, who(req))));

// ---- the renewals report (Servers and Domains both print it)
router.get('/renewals/print', requireAnyPrivilege([['hosting.servers', 'view'], ['hosting.domains', 'view']]), async (req, res) => {
  sendPdf(res, await printRenewals(query(req), who(req)));
});

// ---- domains
router.get('/domains', DOMAINS('view'), async (req, res) => list(res, await service.listDomains(query(req))));
router.get('/domains/export', DOMAINS('view'), async (req, res) => sendExport(res, await exportDomains(query(req))));
router.get('/domains/environment-choices', requireAnyPrivilege([['hosting.domains', 'add'], ['hosting.domains', 'edit']]), async (_req, res) => {
  res.json({ data: await service.environmentChoices() });
});
router.post('/domains', DOMAINS('add'), async (req, res) => res.status(201).json({ data: await service.createDomain(req.body || {}, ctx(req)) }));
router.get('/domains/:id', DOMAINS('view'), async (req, res) => res.json({ data: await service.getDomain(req.params.id) }));
router.put('/domains/:id', DOMAINS('edit'), async (req, res) => res.json({ data: await service.updateDomain(req.params.id, req.body || {}, ctx(req)) }));
router.post('/domains/:id/renew', DOMAINS('edit'), async (req, res) => res.json({ data: await service.renewDomain(req.params.id, ctx(req)) }));
router.delete('/domains/:id', DOMAINS('delete'), async (req, res) => res.json({ data: await service.removeDomain(req.params.id, ctx(req)) }));

// ---- a project's environments and their deployments
router.get('/projects/:projectId/environments', ENVS('view'), async (req, res) => list(res, await service.listEnvironments(req.params.projectId, query(req), ctx(req))));
router.get('/projects/:projectId/environments/export', ENVS('view'), async (req, res) => sendExport(res, await exportEnvironments(query(req), req.params.projectId, ctx(req))));
router.post('/projects/:projectId/environments', ENVS('add'), async (req, res) => {
  res.status(201).json({ data: await service.createEnvironment(req.params.projectId, req.body || {}, ctx(req)) });
});
router.get('/environments/:id', ENVS('view'), async (req, res) => res.json({ data: await service.getEnvironment(req.params.id) }));
router.put('/environments/:id', ENVS('edit'), async (req, res) => res.json({ data: await service.updateEnvironment(req.params.id, req.body || {}, ctx(req)) }));
router.get('/environments/:id/deployments', ENVS('view'), async (req, res) => list(res, await service.listDeployments(req.params.id, query(req))));
router.post('/environments/:id/deployments', requirePrivilege('hosting.deployments', 'add'), async (req, res) => {
  res.status(201).json({ data: await service.logDeployment(req.params.id, req.body || {}, ctx(req)) });
});

module.exports = router;
