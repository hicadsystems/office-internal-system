'use strict';

/*
 * /api/vault (WP6). Every route after requireAuth carries its privilege; which secret a person reaches is decided in
 * the service by vault.access.js. Fixed paths come before `/:id`. No answer of a list, a record, an error, a printout
 * or an export ever carries a value: only POST /secrets/:id/reveal does, with Cache-Control: no-store.
 *
 *   GET    /meta                              templates, the settings the screens show, the project filter  (vault.secrets or vault.company view)
 *   GET    /secrets                           ?q=&scope=&template=&project=&filter=rotation&page=   the Vault page, 10 a page (vault.secrets view)
 *   POST   /secrets                           Add Secret (company: vault.company add)                        (vault.secrets or vault.company add)
 *   GET    /company                           ?q=&page=   Company Secrets, 10 a page                         (vault.company view)
 *   GET    /projects/:id                      a project's Secrets tab: its own, each environment's, canManageGrants (vault.secrets view)
 *   GET    /projects/:id/grants               ?page=   its production grants, 10 a page                       (vault.secrets view)
 *   GET    /projects/:id/grant-choices        Grant Access's members and targets (an administrator or a lead) (vault.secrets edit)
 *   POST   /projects/:id/grants               Grant Access (an administrator or a lead)                       (vault.secrets edit)
 *   DELETE /grants/:id                        Revoke (an administrator or a lead)                             (vault.secrets edit)
 *   GET    /scopes/:type/:id/secrets          ?page=   one scope's secrets (project, environment, server), 10 a page (vault.secrets view)
 *   GET    /offboarding/people                the report's picker                                             (vault.offboarding view)
 *   GET    /offboarding/print                 ?userId=   D3's offboarding checklist (PDF), not paged          (vault.offboarding view)
 *   GET    /offboarding/export                ?userId=   the same rows as Excel, not paged                    (vault.offboarding view)
 *   GET    /offboarding                       ?userId=&page=   the report, 10 a page                          (vault.offboarding view)
 *   GET    /secrets/:id                       the record (no value)                                           (vault.secrets or vault.company view)
 *   PUT    /secrets/:id                       Edit                                                            (vault.secrets or vault.company edit)
 *   POST   /secrets/:id/rotated               Mark Rotated                                                    (vault.secrets or vault.company edit)
 *   POST   /secrets/:id/reveal                the value: re-authentication within vault.reauth_minutes, at most
 *                                             vault.reveals_per_hour a person an hour, REVEAL audited, no-store (vault.secrets or vault.company view)
 *   DELETE /secrets/:id                       Wipe                                                            (vault.secrets or vault.company delete)
 *
 * WP7, the operations around the vault (administrators):
 *   GET    /import                            the four templates: their columns and what a column may hold   (imports.secrets add)
 *   GET    /import/:template/template         the template (.xlsx), headers only                              (imports.secrets add)
 *   POST   /import/:template/columns          the file's raw bytes: its columns, each with the target its name
 *                                             suggests, and its row count. No value                         (imports.secrets add)
 *   POST   /import/:template/review           ?map=1:label;2:scope;...   every row checked, nothing saved; the rows
 *                                             (label, scope, ready) and the problem rows. No value           (imports.secrets add)
 *   POST   /import/:template                  ?map=...&expect=N   the ready rows imported in one transaction    (imports.secrets add)
 *   GET    /operations                        Restore Drill and Keys: the last drill, the warning, the custodians (vault.operations view)
 *   GET    /drills                            ?page=   the drill history, 10 a page                          (vault.operations view)
 *   GET    /drills/choices                    Record Drill's Done By: the active administrators              (vault.operations add)
 *   POST   /drills                            Record Drill                                                   (vault.operations add)
 *   POST   /custodians                        Name Custodian or Change: { copy, userId, holdsSince }          (vault.operations add)
 *   POST   /custodians/:id/check              Record a Check of a key copy                                   (vault.operations add)
 * An import's file is the request's body (application/octet-stream), at most 5 MB (413 IMPORT_TOO_LARGE), read in
 * memory and never written to disk. The map carries column numbers and target codes only: never a header or a value.
 *
 * The service checks the screen of the secret's own scope (a company secret needs vault.company's action, any other
 * vault.secrets'), so the routes that serve both take either privilege.
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const service = require('./vault.service');
const importer = require('./vault.import');
const operations = require('./vault.operations');
const { AppError } = require('../../shared/errors');
const { printOffboarding, exportOffboarding } = require('./vault.printouts');
const settings = require('../../shared/settings');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth, requireConfirmed } = require('../../middleware/auth');
const { requirePrivilege, requireAnyPrivilege, can } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

// never cache anything the vault answers (the reveal above all)
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const ctx = (req) => ({
  actor: req.actor,
  userId: req.user.id,
  fullAccess: !!req.user.fullAccess,
  user: { id: req.user.id, fullAccess: !!req.user.fullAccess },
  can: (screen, action) => can(req.user, screen, action),
});
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r, extra = {}) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages, ...extra } });
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

const SECRETS = (action) => requirePrivilege('vault.secrets', action);
const EITHER = (action) => requireAnyPrivilege([['vault.secrets', action], ['vault.company', action]]);
const OFFBOARDING = requirePrivilege('vault.offboarding', 'view');

// the reveal's hourly limit, per person (never per address): vault.reveals_per_hour, read on each request so a new
// value applies at once. Refused reveals (no access, no fresh confirmation, wiped) do not count.
const revealLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: async () => settings.number('vault.reveals_per_hour'),
  keyGenerator: (req) => `user:${req.user.id}`,
  skipFailedRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  handler: async (_req, _res, next, options) => {
    const n = typeof options.limit === 'function' ? await options.limit() : options.limit;
    next(service.limitError(n));
  },
});
const reauth = requireConfirmed(async () => settings.number('vault.reauth_minutes'));

router.get('/meta', EITHER('view'), async (req, res) => res.json({ data: await service.meta(ctx(req)) }));

// ---- lists
router.get('/secrets', SECRETS('view'), async (req, res) => list(res, await service.listMine(query(req), ctx(req))));
router.post('/secrets', EITHER('add'), async (req, res) => res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) }));
router.get('/company', requirePrivilege('vault.company', 'view'), async (req, res) => {
  const r = await service.listCompany(query(req), ctx(req));
  list(res, r, { canAdd: r.canAdd });
});
router.get('/projects/:id', SECRETS('view'), async (req, res) => res.json({ data: await service.projectSecrets(req.params.id, ctx(req)) }));
router.get('/projects/:id/grants', SECRETS('view'), async (req, res) => {
  const r = await service.listGrants(req.params.id, query(req), ctx(req));
  list(res, r, { canManage: r.canManage });
});
router.get('/projects/:id/grant-choices', SECRETS('edit'), async (req, res) => res.json({ data: await service.grantChoices(req.params.id, ctx(req)) }));
router.post('/projects/:id/grants', SECRETS('edit'), async (req, res) => res.status(201).json({ data: await service.createGrant(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/grants/:id', SECRETS('edit'), async (req, res) => res.json({ data: await service.revokeGrant(req.params.id, ctx(req)) }));
router.get('/scopes/:type/:id/secrets', SECRETS('view'), async (req, res) => {
  const type = ['project', 'environment', 'server'].includes(req.params.type) ? req.params.type : 'none';
  const r = await service.listScope(type, req.params.id, query(req), ctx(req));
  list(res, r, { canAdd: r.canAdd });
});

// ---- the offboarding report
router.get('/offboarding/people', OFFBOARDING, async (_req, res) => res.json({ data: await service.offboardingPeople() }));
router.get('/offboarding/print', OFFBOARDING, async (req, res) => sendPdf(res, await printOffboarding(query(req).userId, who(req))));
router.get('/offboarding/export', OFFBOARDING, async (req, res) => {
  const { buffer, fileName } = await exportOffboarding(query(req).userId);
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${fileName}"`,
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(buffer);
});
router.get('/offboarding', OFFBOARDING, async (req, res) => {
  const r = await service.offboarding(query(req).userId, query(req));
  res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages, person: r.person, summary: r.summary } });
});

// ---- WP7: Import Passwords (imports.secrets add). The file is read in memory, never saved.
const IMPORT = requirePrivilege('imports.secrets', 'add');
const raw = express.raw({ type: () => true, limit: importer.MAX_FILE_BYTES });
function fileBody(req, res, next) {
  raw(req, res, (err) => {
    if (err && err.type === 'entity.too.large') {
      return next(new AppError(413, 'IMPORT_TOO_LARGE', 'The file is larger than 5 MB. Split it into smaller files.'));
    }
    return next(err);
  });
}
router.get('/import', IMPORT, async (_req, res) => res.json({ data: importer.templates() }));
router.get('/import/:template/template', IMPORT, async (req, res) => {
  const { buffer, filename } = await importer.templateFile(req.params.template);
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(buffer);
});
router.post('/import/:template/columns', IMPORT, fileBody, async (req, res) => res.json({ data: await importer.columns(req.params.template, req.body) }));
router.post('/import/:template/review', IMPORT, fileBody, async (req, res) => {
  res.json({ data: await importer.review(req.params.template, query(req).map, req.body, ctx(req)) });
});
router.post('/import/:template', IMPORT, fileBody, async (req, res) => {
  const qs = query(req);
  res.status(201).json({ data: await importer.importRows(req.params.template, qs.map, req.body, qs.expect, ctx(req)) });
});

// ---- WP7: Restore Drill and Keys (vault.operations)
const OPS = (action) => requirePrivilege('vault.operations', action);
router.get('/operations', OPS('view'), async (req, res) => res.json({ data: await operations.status(ctx(req)) }));
router.get('/drills/choices', OPS('add'), async (req, res) => res.json({ data: await operations.drillChoices(ctx(req)) }));
router.get('/drills', OPS('view'), async (req, res) => list(res, await operations.listDrills(query(req))));
router.post('/drills', OPS('add'), async (req, res) => res.status(201).json({ data: await operations.recordDrill(req.body || {}, ctx(req)) }));
router.post('/custodians', OPS('add'), async (req, res) => res.json({ data: await operations.setCustodian(req.body || {}, ctx(req)) }));
router.post('/custodians/:id/check', OPS('add'), async (req, res) => res.json({ data: await operations.checkCustodian(req.params.id, req.body || {}, ctx(req)) }));

// ---- one secret
router.get('/secrets/:id', EITHER('view'), async (req, res) => res.json({ data: await service.get(req.params.id, ctx(req)) }));
router.put('/secrets/:id', EITHER('edit'), async (req, res) => res.json({ data: await service.update(req.params.id, req.body || {}, ctx(req)) }));
router.post('/secrets/:id/rotated', EITHER('edit'), async (req, res) => res.json({ data: await service.markRotated(req.params.id, ctx(req)) }));
router.post('/secrets/:id/reveal', EITHER('view'), reauth, revealLimit, async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  res.json({ data: await service.reveal(req.params.id, ctx(req)) });
});
router.delete('/secrets/:id', EITHER('delete'), async (req, res) => res.json({ data: await service.wipe(req.params.id, ctx(req)) }));

module.exports = router;
