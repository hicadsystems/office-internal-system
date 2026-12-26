'use strict';

/*
 * The billing module's exports (WP12; shared/exports.js), administrators only: the invoices the list's filters match, and
 * every payment of those invoices. Amounts are whole minor units here; shared/excel.js writes them with two decimals. A
 * draft has no number, and its total is worked out now, as the list shows it.
 */
const { exporter } = require('../../shared/exports');
const service = require('./billing.service');

const CURRENCY = { key: 'currency', header: 'Currency', width: 10 };

const exportInvoices = exporter(async (query) => ({
  name: 'invoices',
  sheet: 'Invoices',
  columns: [
    { key: 'number', header: 'Number', width: 18 },
    { key: 'client', header: 'Client', width: 30 },
    { key: 'project', header: 'Project', width: 30 },
    { key: 'status', header: 'Status', width: 12 },
    { key: 'issueDate', header: 'Issued', kind: 'date' },
    { key: 'dueDate', header: 'Due', kind: 'date' },
    CURRENCY,
    { key: 'total', header: 'Total', kind: 'money' },
    { key: 'paid', header: 'Paid', kind: 'money' },
    { key: 'balance', header: 'Balance', kind: 'money' },
  ],
  rows: (await service.exportList(query)).map((i) => ({ ...i, client: i.client.name, project: i.project ? i.project.name : '', status: i.stateLabel })),
}));

const exportPayments = exporter(async (query) => ({
  name: 'payments',
  sheet: 'Payments',
  columns: [
    { key: 'invoice', header: 'Invoice', width: 18 },
    { key: 'date', header: 'Date', kind: 'date' },
    CURRENCY,
    { key: 'amount', header: 'Amount', kind: 'money' },
    { key: 'method', header: 'Method', width: 20 },
    { key: 'reference', header: 'Reference', width: 36 },
  ],
  rows: await service.exportPaymentList(query),
}));

module.exports = { exportInvoices, exportPayments };
