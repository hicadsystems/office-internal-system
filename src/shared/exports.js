'use strict';

/*
 * Exports (WP12): what every module's <module>.exports.js shares. An export is the list's own query with the list's own
 * filters, never paged: every row they match (CONVENTIONS.md, API). It never carries a secret, and the vault exports
 * nothing but the offboarding checklist (vault.printouts.js).
 *
 *   const { exporter, sendExport } = require('../../shared/exports');
 *   const exportServers = exporter(async (query) => ({ name: 'servers', sheet: 'Servers', columns, rows }));
 *   router.get('/servers/export', SERVERS('view'), async (req, res) => sendExport(res, await exportServers(query(req))));
 *
 * ?format=xlsx (the default) or csv; anything else is 422, before the rows are read. Columns are shared/excel.js's.
 */
const { buildWorkbook, buildCsv } = require('./excel');
const { validationError } = require('./errors');

const TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

/** Wraps a function that answers { name, sheet, columns, rows } into one that answers the file. */
function exporter(read) {
  return async (query = {}, ...rest) => {
    const format = query.format || 'xlsx';
    if (!Object.prototype.hasOwnProperty.call(TYPES, format)) throw validationError('Choose Excel or CSV.', { format: 'Choose Excel or CSV.' });
    const { name, ...table } = await read(query, ...rest);
    const buffer = format === 'csv' ? Buffer.from(buildCsv(table), 'utf8') : await buildWorkbook(table);
    return { buffer, type: TYPES[format], fileName: `OIS_${name}.${format}` };
  };
}

/** Sends an export as a download, never cached. `fileName` is the module's own, never a person's text. */
function sendExport(res, { buffer, type, fileName }) {
  res.set({
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${fileName}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  res.send(buffer);
}

const yesNo = (v) => (v ? 'Yes' : 'No');

module.exports = { exporter, sendExport, yesNo };
