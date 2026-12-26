'use strict';

/*
 * /api/billing (WP11), administrators only: every route after requireAuth carries its privilege, which no other role is
 * granted. Amounts are whole minor units in every answer, and typed text ('1,250.50') in a request. Fixed paths come before
 * `/:id`.
 *
 * Invoices (billing.invoices)
 *   GET    /invoices/meta                the clients (with their projects, and whether they have billing details), the years  view
 *   GET    /invoices?clientId=&status=&year=&q=&filter=outstanding|overdue&page=      10 a page, with the figures in `summary`  view
 *   GET    /invoices/print?...           the billing report for the same filters, also from= and to= (PDF)                    view
 *   GET    /invoices/export?...          ?format=xlsx|csv and the same filters: every invoice (WP12)                          view
 *   GET    /invoices/payments/export?... every payment of those invoices (WP12)                                               view
 *   POST   /invoices                     New Invoice: { clientId, projectId, from, to, takeTime }                             add
 *   GET    /invoices/:id                 the invoice, its lines and totals; a draft's worked out now                          view
 *   DELETE /invoices/:id                 Delete Draft: its time is released                                                   delete
 *   GET    /invoices/:id/print           the invoice (PDF), DRAFT or VOID stamped                                             view
 *   GET    /invoices/:id/payments        10 a page                                                                            view
 *   GET    /invoices/:id/history         10 a page, from the audit trail                                                      view
 *   GET    /invoices/:id/time            Add Time's entries, 10 a page, and every person's in `summary`                       edit
 *   POST   /invoices/:id/time            { entryIds }                                                                         edit
 *   DELETE /invoices/:id/time/:entryId   release one entry                                                                    edit
 *   POST   /invoices/:id/lines           Add Fixed Line: { description, quantity, unitPrice }                                 edit
 *   GET    /invoices/:id/lines/:key/entries   the entries behind a draft's time line, 10 a page                               view
 *   DELETE /invoices/:id/lines/:key      remove a line; a time line's entries are released                                    edit
 *   POST   /invoices/:id/issue           { expectedTotal }                                                                    approve
 *   POST   /invoices/:id/void            { reason }                                                                           approve
 *   POST   /invoices/:id/payments        { date, amount, methodId, reference }                                                edit
 *   DELETE /invoices/:id/payments/:paymentId   { reason }                                                                     delete
 *   POST   /invoices/:id/email           { to }: the address the person confirmed                                             edit
 * Rates and Billing Details (billing.rates)
 *   GET    /rates                        every client, 10 a page                                                              view
 *   GET    /rates/:clientId              its details, and what Add Rate may apply to                                          view
 *   GET    /rates/:clientId/rates        every rate with its history, 10 a page                                               view
 *   POST   /rates/:clientId/rates        { appliesTo, rate, from }                                                            edit
 *   PUT    /rates/:clientId/details      { billTo, email }                                                                    edit
 */
const express = require('express');
const service = require('./billing.service');
const rates = require('./billing.rates');
const { printInvoice, printReport } = require('./billing.printouts');
const { exportInvoices, exportPayments } = require('./billing.exports');
const { sendExport } = require('../../shared/exports');
const { contextOf } = require('../projects/projects.service');
const { sendPdf } = require('../../shared/printouts');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const ctx = (req) => contextOf(req);
const who = (req) => req.user.fullName || req.user.username;
const list = (res, r) => res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages }, summary: r.summary });
// Express 5: req.query values may be arrays; the services read strings
const query = (req) => Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, typeof v === 'string' ? v : '']));

const may = (action) => requirePrivilege('billing.invoices', action);
const VIEW = may('view');
const EDIT = may('edit');

router.get('/invoices/meta', VIEW, async (req, res) => res.json({ data: await service.meta() }));
router.get('/invoices/print', VIEW, async (req, res) => sendPdf(res, await printReport(query(req), who(req))));
router.get('/invoices/export', VIEW, async (req, res) => sendExport(res, await exportInvoices(query(req))));
router.get('/invoices/payments/export', VIEW, async (req, res) => sendExport(res, await exportPayments(query(req))));
router.get('/invoices', VIEW, async (req, res) => list(res, await service.list(query(req))));
router.post('/invoices', may('add'), async (req, res) => res.status(201).json({ data: await service.create(req.body || {}, ctx(req)) }));

router.get('/invoices/:id', VIEW, async (req, res) => res.json({ data: await service.get(req.params.id) }));
router.delete('/invoices/:id', may('delete'), async (req, res) => res.json({ data: await service.removeDraft(req.params.id, ctx(req)) }));
router.get('/invoices/:id/print', VIEW, async (req, res) => sendPdf(res, await printInvoice(req.params.id, who(req))));
router.get('/invoices/:id/payments', VIEW, async (req, res) => list(res, await service.paymentsPage(req.params.id, query(req))));
router.get('/invoices/:id/history', VIEW, async (req, res) => list(res, await service.historyPage(req.params.id, query(req))));

router.get('/invoices/:id/time', EDIT, async (req, res) => list(res, await service.freeTime(req.params.id, query(req))));
router.post('/invoices/:id/time', EDIT, async (req, res) => res.json({ data: await service.addTime(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/invoices/:id/time/:entryId', EDIT, async (req, res) => res.json({ data: await service.removeEntry(req.params.id, req.params.entryId, ctx(req)) }));
router.post('/invoices/:id/lines', EDIT, async (req, res) => res.status(201).json({ data: await service.addFixedLine(req.params.id, req.body || {}, ctx(req)) }));
router.get('/invoices/:id/lines/:key/entries', VIEW, async (req, res) => list(res, await service.lineEntries(req.params.id, req.params.key, query(req))));
router.delete('/invoices/:id/lines/:key', EDIT, async (req, res) => res.json({ data: await service.removeLine(req.params.id, req.params.key, ctx(req)) }));

router.post('/invoices/:id/issue', may('approve'), async (req, res) => res.json({ data: await service.issue(req.params.id, req.body || {}, ctx(req)) }));
router.post('/invoices/:id/void', may('approve'), async (req, res) => res.json({ data: await service.voidInvoice(req.params.id, req.body || {}, ctx(req)) }));
router.post('/invoices/:id/payments', EDIT, async (req, res) => res.status(201).json({ data: await service.addPayment(req.params.id, req.body || {}, ctx(req)) }));
router.delete('/invoices/:id/payments/:paymentId', may('delete'), async (req, res) => res.json({ data: await service.removePayment(req.params.id, req.params.paymentId, req.body || {}, ctx(req)) }));
router.post('/invoices/:id/email', EDIT, async (req, res) => res.json({ data: await service.email(req.params.id, req.body || {}, ctx(req), (id) => printInvoice(id, who(req))) }));

const RATES = requirePrivilege('billing.rates', 'view');
const RATES_EDIT = requirePrivilege('billing.rates', 'edit');
router.get('/rates', RATES, async (req, res) => list(res, await rates.list(query(req))));
router.get('/rates/:clientId', RATES, async (req, res) => res.json({ data: await rates.get(req.params.clientId) }));
router.get('/rates/:clientId/rates', RATES, async (req, res) => list(res, await rates.rates(req.params.clientId, query(req))));
router.post('/rates/:clientId/rates', RATES_EDIT, async (req, res) => res.status(201).json({ data: await rates.addRate(req.params.clientId, req.body || {}, ctx(req)) }));
router.put('/rates/:clientId/details', RATES_EDIT, async (req, res) => res.json({ data: await rates.saveDetails(req.params.clientId, req.body || {}, ctx(req)) }));

module.exports = router;
