'use strict';

/*
 * Billing (WP11): rates and billing details, invoices drafted from logged time and fixed lines, Issue, Void, payments,
 * E-mail Invoice, the invoice and billing report printouts (billing.printouts.js) and the daily overdue note
 * (billing.jobs.js). Money is whole minor units, never a float (billing.money.js).
 *
 * The Administrator's alone: no seed grants any of these privileges to the Developer role (CONVENTIONS.md). Invoices:
 * add makes a draft, edit fills it, records payments and e-mails it, delete removes a draft or a wrong payment, approve
 * issues and voids.
 */
module.exports = {
  key: 'billing',
  label: 'Billing',
  basePath: '/api/billing',
  routes: './billing.routes',
  order: 540,
  privileges: [
    { screen: 'billing.invoices', label: 'Invoices', actions: ['view', 'add', 'edit', 'delete', 'approve'] },
    { screen: 'billing.rates', label: 'Rates and Billing Details', actions: ['view', 'edit'] },
  ],
};
