'use strict';

/*
 * /api/sprints (WP9). Every route after requireAuth carries its privilege; the record rules (who plans, starts, completes
 * and deletes a sprint; who moves a task between sprints) are the service's. Fixed paths come before `/:id`.
 *
 *   GET    /projects                  the projects the backlog page offers; ?filter=mine those with an active
 *                                     sprint of the person's (the dashboard's link, WP12)                    (view)
 *   GET    /choices?projectId=        a project's planned and active sprints: the board's Sprint filter, the task
 *                                     form's Sprint, Move to Sprint             (sprints.backlog, tasks.board or tasks.list view)
 *   GET    /backlog?projectId=        the backlog page: the active sprint, the planned ones, the backlog's numbers and
 *                                     how many are closed                                                   (view)
 *   GET    /closed?projectId=&page=   the project's closed sprints, newest first, 10 a page                 (view)
 *   GET    /tasks?sprintId=|projectId=&page=   one section's tasks, 10 a page (a sprint's, or the backlog's)  (view)
 *   POST   /tasks/:taskId/move        { sprintId }: Move to Sprint, and a drag between sections (empty: the backlog)
 *                                     the project's members, leads and administrators (the service decides)  (edit)
 *   POST   /                          New Sprint: administrators and the project's leads (the service decides) (add)
 *   GET    /:id                       the sprint's dialog: numbers, burndown, carried over, `me`            (view)
 *   GET    /:id/print                 the sprint report (PDF)                                               (view)
 *   PUT    /:id                       Edit (a planned or active sprint)                                     (edit)
 *   POST   /:id/start                 Start                                                                 (edit)
 *   POST   /:id/complete              { to }: Complete; the unfinished tasks go to `to` (a planned sprint) or the backlog
 *                                                                                                           (edit)
 *   DELETE /:id                       a planned sprint; its tasks go back to the backlog          (delete or edit)
 *
 * Starting and completing change a sprint, so they take the edit privilege; the service lets only administrators and
 * the project's leads do them. Delete takes the delete privilege or the edit one, decided by the service the same way:
 * a lead holds the Developer role, which is granted view, add and edit (seed 008_sprints.sql), as with WP8's tasks.
 */
const express = require('express');
const service = require('./sprints.service');
const { printSprintReport } = require('./sprints.printouts');
const { contextOf } = require('../projects/projects.service');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege, requireAnyPrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const ctx = (req) => contextOf(req);
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages } });
// Express 5: req.query values may be arrays; the service reads strings
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

const VIEW = requirePrivilege('sprints.backlog', 'view');
const SEES_SPRINTS = requireAnyPrivilege([['sprints.backlog', 'view'], ['tasks.board', 'view'], ['tasks.list', 'view']]);

router.get('/projects', VIEW, async (req, res) => res.json({ data: await service.projectChoices(query(req), ctx(req)) }));
router.get('/choices', SEES_SPRINTS, async (req, res) => res.json({ data: await service.choices(query(req)) }));
router.get('/backlog', VIEW, async (req, res) => res.json({ data: await service.backlog(query(req), ctx(req)) }));
router.get('/closed', VIEW, async (req, res) => list(res, await service.closedList(query(req))));
router.get('/tasks', VIEW, async (req, res) => list(res, await service.sectionTasks(query(req), ctx(req))));
router.post('/tasks/:taskId/move', requirePrivilege('sprints.backlog', 'edit'), async (req, res) => {
  res.json({ data: await service.moveTask(req.params.taskId, req.body || {}, ctx(req)) });
});
router.post('/', requirePrivilege('sprints.backlog', 'add'), async (req, res) => res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) }));

router.get('/:id', VIEW, async (req, res) => res.json({ data: await service.get(req.params.id, ctx(req)) }));
router.get('/:id/print', VIEW, async (req, res) => sendPdf(res, await printSprintReport(req.params.id, who(req))));
router.put('/:id', requirePrivilege('sprints.backlog', 'edit'), async (req, res) => res.json({ data: await service.update(req.params.id, req.body || {}, ctx(req)) }));
router.post('/:id/start', requirePrivilege('sprints.backlog', 'edit'), async (req, res) => res.json({ data: await service.start(req.params.id, ctx(req)) }));
router.post('/:id/complete', requirePrivilege('sprints.backlog', 'edit'), async (req, res) => {
  res.json({ data: await service.complete(req.params.id, req.body || {}, ctx(req)) });
});
router.delete('/:id', requireAnyPrivilege([['sprints.backlog', 'delete'], ['sprints.backlog', 'edit']]), async (req, res) => {
  res.json({ data: await service.remove(req.params.id, ctx(req)) });
});

module.exports = router;
