'use strict';

/*
 * /api/time (WP10). Every route after requireAuth carries its privilege; the record rules (who logs on which project,
 * who changes an entry, the edit window, an invoiced entry, Team Time's scope) are the service's. Fixed paths come before
 * `/:id`.
 *
 *   GET    /meta                     Log Time's projects (those the person may log on), the edit window, today
 *                                                                              (time.mine view or time.team view)
 *   GET    /tasks?projectId=         a project's tasks for the Task dropdown, the open ones first   (as /meta)
 *   GET    /mine?week=               My Time: the week from Monday holding `week` (today's by default), its entries,
 *                                    each day's total, the week's totals and the timer             (time.mine view)
 *   GET    /mine/print?from=&to=     My Time's timesheet (PDF)                                      (time.mine view)
 *   GET    /mine/export?week=        ?format=xlsx|csv: the week's entries (WP12)                    (time.mine view)
 *   GET    /timer                    the person's running timer, or null                            (time.mine view)
 *   POST   /timer                    Start: { projectId, taskId, note }                             (time.mine add)
 *   POST   /timer/stop               Stop: what Log Time fills in (date, minutes rounded up, project, task, note)
 *                                                                                                  (time.mine add)
 *   GET    /team/meta                Team Time's scope and its Person and Project choices           (time.team view)
 *   GET    /team?personId=&projectId=&from=&to=&billable=yes|no&q=&filter=unbilled&page=
 *                                    Team Time: 10 a page, and the totals by person and by project (time.team view)
 *   GET    /team/print?...           Team Time's timesheet with the same filters (PDF)              (time.team view)
 *   GET    /team/export?...          ?format= and the same filters: every entry (WP12)              (time.team view)
 *   GET    /task/:taskId?page=       a task's Time tab: the people who logged time on it, 10 a page (time.mine view,
 *                                    tasks.board view or tasks.list view)
 *   POST   /entries                  Log Time: an entry of the person signed in                     (time.mine add)
 *   GET    /entries/:id              one entry: its author, the project's leads, administrators
 *                                                                              (time.mine view or time.team view)
 *   PUT    /entries/:id              Edit: the author within the edit window, or an administrator   (time.mine edit)
 *   DELETE /entries/:id              Delete: the same                                               (time.mine delete)
 */
const express = require('express');
const service = require('./time.service');
const { printTimesheet } = require('./time.printouts');
const { exportMine, exportTeam } = require('./time.exports');
const { sendExport } = require('../../shared/exports');
const { contextOf } = require('../projects/projects.service');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege, requireAnyPrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const ctx = (req) => contextOf(req);
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages }, summary: r.summary });
// Express 5: req.query values may be arrays; the service reads strings
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

const MINE = requirePrivilege('time.mine', 'view');
const TEAM = requirePrivilege('time.team', 'view');
const EITHER = requireAnyPrivilege([['time.mine', 'view'], ['time.team', 'view']]);
const TASK_TIME = requireAnyPrivilege([['time.mine', 'view'], ['tasks.board', 'view'], ['tasks.list', 'view']]);

router.get('/meta', EITHER, async (req, res) => res.json({ data: await service.meta(ctx(req)) }));
router.get('/tasks', EITHER, async (req, res) => res.json({ data: await service.projectTasks(query(req), ctx(req)) }));

router.get('/mine', MINE, async (req, res) => res.json({ data: await service.mine(query(req), ctx(req)) }));
router.get('/mine/print', MINE, async (req, res) => sendPdf(res, await printTimesheet(query(req), ctx(req), 'mine', who(req))));
router.get('/mine/export', MINE, async (req, res) => sendExport(res, await exportMine(query(req), ctx(req))));

router.get('/timer', MINE, async (req, res) => res.json({ data: await service.timer(ctx(req)) }));
router.post('/timer', requirePrivilege('time.mine', 'add'), async (req, res) => res.status(201).json({ data: await service.startTimer(req.body || {}, ctx(req)) }));
router.post('/timer/stop', requirePrivilege('time.mine', 'add'), async (req, res) => res.json({ data: await service.stopTimer(ctx(req)) }));

router.get('/team/meta', TEAM, async (req, res) => res.json({ data: await service.teamMeta(ctx(req)) }));
router.get('/team/print', TEAM, async (req, res) => sendPdf(res, await printTimesheet(query(req), ctx(req), 'team', who(req))));
router.get('/team/export', TEAM, async (req, res) => sendExport(res, await exportTeam(query(req), ctx(req), { numbers: req.can('billing.invoices', 'view') })));
router.get('/team', TEAM, async (req, res) => list(res, await service.team(query(req), ctx(req))));

router.get('/task/:taskId', TASK_TIME, async (req, res) => list(res, await service.taskTime(req.params.taskId, query(req), ctx(req))));

router.post('/entries', requirePrivilege('time.mine', 'add'), async (req, res) => res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) }));
router.get('/entries/:id', EITHER, async (req, res) => res.json({ data: await service.get(req.params.id, ctx(req)) }));
router.put('/entries/:id', requirePrivilege('time.mine', 'edit'), async (req, res) => res.json({ data: await service.update(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/entries/:id', requirePrivilege('time.mine', 'delete'), async (req, res) => res.json({ data: await service.remove(req.params.id, ctx(req)) }));

module.exports = router;
