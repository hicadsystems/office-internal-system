'use strict';

/*
 * /api/tasks (WP8). Every route after requireAuth carries its privilege; the record rules (who adds or changes a task,
 * who deletes one, who edits a comment) are the service's. The board (tasks.board) and the list with My Tasks
 * (tasks.list) are two screens over the same tasks, so a task is read with either screen's view, and added or changed
 * with either screen's add or edit. Fixed paths come before `/:id`.
 *
 *   GET    /meta                       statuses, projects (next key, may the person add), people    (either view)
 *   GET    /board                      ?projectId=&assigneeId=&typeId=&priorityId=   one project's
 *                                      tasks, every one (not paged: a board is seen whole)           (tasks.board view)
 *   GET    /                           ?q=&projectId=&assigneeId=|none&statusId=&status=open&priorityId=&typeId=&mine=1
 *                                      &filter=overdue&page=   10 a page; mine=1 is My Tasks         (tasks.list view)
 *   GET    /export                     ?format=xlsx|csv and the same filters, or view=board and the
 *                                      board's: every row (WP12)                                     (either view)
 *   GET    /print                      the same filters: the task report (PDF), not paged             (tasks.list view)
 *   GET    /parent-choices             ?projectId=   the form's Parent Task list                       (either add or edit)
 *   POST   /                           New Task, Add Subtask (parentId)                               (either add)
 *   GET    /:id                        the task, its subtasks and what the person may do (`me`)       (either view)
 *   PUT    /:id                        Edit                                                           (either edit)
 *   POST   /:id/move                   { statusId }: the board's drag, Move, the dialog's Status      (either edit)
 *   DELETE /:id                        soft delete: an administrator or a lead (the service decides)  (either edit)
 *   GET    /:id/comments               ?page=|last   10 a page, oldest first                          (either view)
 *   POST   /:id/comments               Comment: anyone who may see the task                           (either view)
 *   PUT    /:id/comments/:commentId    Edit a comment: its author only (the service decides)          (either view)
 *   GET    /:id/activity               ?page=   the Activity tab, 10 a page, newest first             (either view)
 *
 * Delete is guarded by the edit privilege and decided by the service: the brief lets leads delete, and a lead holds the
 * Developer role, which is granted view, add and edit (seed 007_tasks.sql). A comment is guarded by view: anyone who may
 * see a task may comment on it.
 */
const express = require('express');
const service = require('./tasks.service');
const { printTaskReport } = require('./tasks.printouts');
const { exportTasks } = require('./tasks.exports');
const { sendExport } = require('../../shared/exports');
const { contextOf } = require('../projects/projects.service');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege, requireAnyPrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

// the context the service decides with, and the name an e-mail gives the person who did it
const ctx = (req) => ({ ...contextOf(req), fullName: req.user.fullName || req.user.username });
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages } });
// Express 5: req.query values may be arrays; the service reads strings
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

const EITHER = (action) => requireAnyPrivilege([['tasks.board', action], ['tasks.list', action]]);
const EDITING = requireAnyPrivilege([['tasks.board', 'add'], ['tasks.list', 'add'], ['tasks.board', 'edit'], ['tasks.list', 'edit']]);

router.get('/meta', EITHER('view'), async (req, res) => res.json({ data: await service.meta(ctx(req)) }));
router.get('/board', requirePrivilege('tasks.board', 'view'), async (req, res) => res.json({ data: await service.board(query(req)) }));
router.get('/print', requirePrivilege('tasks.list', 'view'), async (req, res) => sendPdf(res, await printTaskReport(query(req), ctx(req), who(req))));
router.get('/export', EITHER('view'), async (req, res) => sendExport(res, await exportTasks(query(req), ctx(req))));
router.get('/parent-choices', EDITING, async (req, res) => res.json({ data: await service.parentChoices(query(req)) }));
router.get('/', requirePrivilege('tasks.list', 'view'), async (req, res) => list(res, await service.list(query(req), ctx(req))));
router.post('/', EITHER('add'), async (req, res) => res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) }));

router.get('/:id', EITHER('view'), async (req, res) => res.json({ data: await service.get(req.params.id, ctx(req)) }));
router.put('/:id', EITHER('edit'), async (req, res) => res.json({ data: await service.update(req.params.id, req.body || {}, ctx(req)) }));
router.post('/:id/move', EITHER('edit'), async (req, res) => res.json({ data: await service.move(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/:id', EITHER('edit'), async (req, res) => res.json({ data: await service.remove(req.params.id, ctx(req)) }));

router.get('/:id/comments', EITHER('view'), async (req, res) => list(res, await service.listComments(req.params.id, query(req), ctx(req))));
router.post('/:id/comments', EITHER('view'), async (req, res) => res.status(201).json({ data: await service.addComment(req.params.id, req.body || {}, ctx(req)) }));
router.put('/:id/comments/:commentId', EITHER('view'), async (req, res) => {
  res.json({ data: await service.editComment(req.params.id, req.params.commentId, req.body || {}, ctx(req)) });
});
router.get('/:id/activity', EITHER('view'), async (req, res) => list(res, await service.activity(req.params.id, query(req))));

module.exports = router;
