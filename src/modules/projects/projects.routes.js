'use strict';

/*
 * /api/projects (WP3). Every route after requireAuth carries its privilege; the record rules (members, leads) are the
 * service's. Fixed paths come before `/:id`.
 *
 *   GET    /meta                         the dialogs' and filters' choices: clients, active people, Works Done years  (projects.list view)
 *   GET    /                             ?q=&statusId=&clientId=&typeId=&leadId=&filter=active|deployed7&page=                 (projects.list view)
 *   GET    /export                       ?format=xlsx|csv and the same filters: every row (WP12)                            (projects.list view)
 *   POST   /                             New Project (with its lead)                                                     (projects.list add)
 *   POST   /legacy                       New Legacy Project: a name and, optionally, a client                            (projects.list add)
 *   GET    /works-done                   ?q=&year=&clientId=&typeId=&page=   10 a page                                  (projects.works-done view)
 *   GET    /works-done/print             the works done report (PDF), the same filters, not paged                       (projects.works-done view)
 *   GET    /works-done/export            ?format= and the same filters: every row (WP12)                                     (projects.works-done view)
 *   GET    /clients/export               ?format=&q=   every row (WP12)                                                     (projects.clients view)
 *   GET    /clients ... /clients/:id/contacts/:contactId                                                                (projects.clients ...)
 *   GET    /:id                          the record: members, repos, stack, links, counts, what the person may do        (projects.list view)
 *   PUT    /:id                          Edit (a member, a lead or an administrator)                                     (projects.list edit)
 *   POST   /:id/reopen                   a completed project back to work (a lead or an administrator)                  (projects.list edit)
 *   DELETE /:id                          soft delete (administrators)                                                    (projects.list delete)
 *   GET    /:id/print                    the project sheet (PDF)                                                         (projects.list view)
 *   GET    /:id/activity                 ?page=   the Activity tab, from the audit trail                                (projects.list view)
 *   GET    /:id/link-choices             the projects a link may point to                                                (projects.list view)
 *   GET|PUT|DELETE /:id/logo             the logo: served to signed-in users with the view privilege; changed by a lead
 *                                        or an administrator (raw bytes, at most 2 MB)                                  (projects.list view / edit)
 *   POST   /:id/members, PUT|DELETE /:id/members/:userId                                                                (projects.list edit)
 *   POST   /:id/repos, PUT|DELETE /:id/repos/:repoId                                                                    (projects.list edit)
 *   PUT    /:id/stack                    { techIds }                                                                     (projects.list edit)
 *   POST   /:id/links, DELETE /:id/links/:linkId                                                                        (projects.list edit)
 */
const express = require('express');
const service = require('./projects.service');
const clients = require('./projects.clients');
const logo = require('./projects.logo');
const { printSheet, printWorksDone } = require('./projects.printouts');
const { exportProjects, exportWorksDone, exportClients } = require('./projects.exports');
const { sendExport } = require('../../shared/exports');
const { sendPdf } = require('../../shared/printouts');
const { MAX_BYTES } = require('../../shared/image');
const { AppError } = require('../../shared/errors');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const ctx = (req) => service.contextOf(req);
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages } });
// Express 5: req.query values may be arrays; the services read strings
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

// a logo upload: the picture's raw bytes, at most 2 MB (as profile.upload.js, with the logo's own error code)
const raw = express.raw({ type: () => true, limit: MAX_BYTES });
function logoBody(req, res, next) {
  raw(req, res, (err) => {
    if (err && err.type === 'entity.too.large') {
      return next(new AppError(413, 'LOGO_TOO_LARGE', 'The logo is larger than 2 MB. Choose a smaller one.'));
    }
    return next(err);
  });
}

const VIEW = requirePrivilege('projects.list', 'view');
const EDIT = requirePrivilege('projects.list', 'edit');

// ---- projects: the list and its choices
router.get('/meta', VIEW, async (_req, res) => res.json({ data: await service.meta() }));
router.get('/', VIEW, async (req, res) => list(res, await service.list(query(req))));
router.get('/export', VIEW, async (req, res) => sendExport(res, await exportProjects(query(req))));
router.post('/', requirePrivilege('projects.list', 'add'), async (req, res) => {
  res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) });
});
router.post('/legacy', requirePrivilege('projects.list', 'add'), async (req, res) => {
  res.status(201).json({ data: await service.createLegacy(req.body || {}, ctx(req)) });
});

// ---- Works Done
router.get('/works-done', requirePrivilege('projects.works-done', 'view'), async (req, res) => list(res, await service.worksDone(query(req))));
router.get('/works-done/print', requirePrivilege('projects.works-done', 'view'), async (req, res) => {
  sendPdf(res, await printWorksDone(query(req), who(req)));
});

router.get('/works-done/export', requirePrivilege('projects.works-done', 'view'), async (req, res) => sendExport(res, await exportWorksDone(query(req))));

// ---- clients and their contacts
router.get('/clients/export', requirePrivilege('projects.clients', 'view'), async (req, res) => sendExport(res, await exportClients(query(req))));
router.get('/clients', requirePrivilege('projects.clients', 'view'), async (req, res) => list(res, await clients.list(query(req))));
router.post('/clients', requirePrivilege('projects.clients', 'add'), async (req, res) => {
  res.status(201).json({ data: await clients.create(req.body || {}, ctx(req)) });
});
router.get('/clients/:clientId', requirePrivilege('projects.clients', 'view'), async (req, res) => {
  res.json({ data: await clients.get(req.params.clientId) });
});
router.put('/clients/:clientId', requirePrivilege('projects.clients', 'edit'), async (req, res) => {
  res.json({ data: await clients.update(req.params.clientId, req.body || {}, ctx(req)) });
});
router.delete('/clients/:clientId', requirePrivilege('projects.clients', 'delete'), async (req, res) => {
  res.json({ data: await clients.remove(req.params.clientId, ctx(req)) });
});
router.post('/clients/:clientId/contacts', requirePrivilege('projects.clients', 'edit'), async (req, res) => {
  res.status(201).json({ data: await clients.saveContact(req.params.clientId, null, req.body || {}, ctx(req)) });
});
router.put('/clients/:clientId/contacts/:contactId', requirePrivilege('projects.clients', 'edit'), async (req, res) => {
  res.json({ data: await clients.saveContact(req.params.clientId, req.params.contactId, req.body || {}, ctx(req)) });
});
router.delete('/clients/:clientId/contacts/:contactId', requirePrivilege('projects.clients', 'edit'), async (req, res) => {
  res.json({ data: await clients.removeContact(req.params.clientId, req.params.contactId, ctx(req)) });
});

// ---- one project
router.get('/:id', VIEW, async (req, res) => res.json({ data: await service.get(req.params.id, ctx(req)) }));
router.put('/:id', EDIT, async (req, res) => res.json({ data: await service.update(req.params.id, req.body || {}, ctx(req)) }));
router.post('/:id/reopen', EDIT, async (req, res) => res.json({ data: await service.reopen(req.params.id, ctx(req)) }));
router.delete('/:id', requirePrivilege('projects.list', 'delete'), async (req, res) => res.json({ data: await service.remove(req.params.id, ctx(req)) }));
router.get('/:id/print', VIEW, async (req, res) => sendPdf(res, await printSheet(req.params.id, ctx(req), who(req))));
router.get('/:id/activity', VIEW, async (req, res) => list(res, await service.activity(req.params.id, query(req))));
router.get('/:id/link-choices', VIEW, async (req, res) => res.json({ data: await service.linkChoices(req.params.id) }));

// the logo: never a static file; private to signed-in users, its version in the URL
router.get('/:id/logo', VIEW, async (req, res) => {
  const { file, mime } = await logo.readLogo(req.params.id);
  res.set({
    'Content-Type': mime,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  });
  res.sendFile(file, { headers: { 'Content-Type': mime }, dotfiles: 'deny', lastModified: false, etag: false });
});
router.put('/:id/logo', EDIT, logoBody, async (req, res) => {
  res.json({ data: { project: await logo.setLogo(req.params.id, req.body, ctx(req)) } });
});
router.delete('/:id/logo', EDIT, async (req, res) => {
  res.json({ data: { project: await logo.removeLogo(req.params.id, ctx(req)) } });
});

// members, repos, the stack, links
router.post('/:id/members', EDIT, async (req, res) => res.status(201).json({ data: await service.addMember(req.params.id, req.body || {}, ctx(req)) }));
router.put('/:id/members/:userId', EDIT, async (req, res) => res.json({ data: await service.setMemberRole(req.params.id, req.params.userId, req.body || {}, ctx(req)) }));
router.delete('/:id/members/:userId', EDIT, async (req, res) => res.json({ data: await service.removeMember(req.params.id, req.params.userId, ctx(req)) }));
router.post('/:id/repos', EDIT, async (req, res) => res.status(201).json({ data: await service.saveRepo(req.params.id, null, req.body || {}, ctx(req)) }));
router.put('/:id/repos/:repoId', EDIT, async (req, res) => res.json({ data: await service.saveRepo(req.params.id, req.params.repoId, req.body || {}, ctx(req)) }));
router.delete('/:id/repos/:repoId', EDIT, async (req, res) => res.json({ data: await service.removeRepo(req.params.id, req.params.repoId, ctx(req)) }));
router.put('/:id/stack', EDIT, async (req, res) => res.json({ data: await service.setStack(req.params.id, req.body || {}, ctx(req)) }));
router.post('/:id/links', EDIT, async (req, res) => res.status(201).json({ data: await service.addLink(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/:id/links/:linkId', EDIT, async (req, res) => res.json({ data: await service.removeLink(req.params.id, req.params.linkId, ctx(req)) }));

module.exports = router;
