'use strict';

/*
 * The Static Tables' printout (P1): Print List, every table's list as D3's `static-table-list` PDF, from the same
 * rows the screen lists (tables.service.js printRows: the search and status filter, the screen's order, not paged).
 *
 *   const out = await printList('project-statuses', { q, status }, 'Adaeze Okonkwo');   // { buffer, fileName }
 *
 * The columns follow the table's config, so a new table or column needs no change here: No, Name, Code, the other
 * columns the list shows (a category or a Yes/No flag such as Production), Colour, System and Active. A select prints
 * its label, a ref the referred row's name, a colour its token's name ("Info"). Wider tables print landscape.
 */
const printouts = require('../../shared/printouts');
const service = require('./tables.service');
const { stem } = require('./tables.config');

const titleCase = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
const optionOf = (o) => (o && typeof o === 'object' ? o : { value: o, label: o });

/** What one column of the list prints for a row. */
function cellOf(column, row) {
  const v = row[column.key];
  if (column.type === 'ref') return row[`${stem(column.key)}_name`] || '';
  if (column.type === 'bool') return v ? 'Yes' : 'No';
  if (column.type === 'color') return titleCase(v);
  if (column.type === 'select') {
    const o = (column.options || []).map(optionOf).find((x) => String(x.value) === String(v));
    return o ? o.label : (v ?? '');
  }
  return v ?? '';
}

const kindOf = (column) => {
  if (column.key === 'name') return 'name';
  if (column.key === 'code') return 'code';
  if (column.type === 'bool') return 'ctr';
  if (column.type === 'number') return 'num';
  if (column.type === 'date') return 'date';
  return undefined;
};

async function printList(slug, query, generatedBy) {
  const { meta, search, status, rows } = await service.printRows(slug, query);
  // the list's columns (name, code, then the others it shows), then the colour
  const listed = meta.columns.filter((c) => c.list && c.type !== 'multi');
  listed.sort((a, b) => (b.key === 'name') - (a.key === 'name') || (b.key === 'code') - (a.key === 'code'));
  const colour = meta.columns.find((c) => c.type === 'color');
  const printed = colour ? [...listed, colour] : listed;

  const columns = [
    { label: 'No', kind: 'index', w: '6%' },
    ...printed.map((c, i) => ({ label: c.label, key: `c${i}`, kind: kindOf(c) })),
    { label: 'System', key: 'system', kind: 'ctr', w: '9%' },
    { label: 'Active', key: 'active', kind: 'ctr', w: '9%' },
  ];
  const tableRows = rows.map((row) => ({
    ...Object.fromEntries(printed.map((c, i) => [`c${i}`, cellOf(c, row)])),
    system: row.is_system ? 'Yes' : 'No',
    active: row.is_active ? 'Yes' : 'No',
  }));

  const data = {
    title: meta.title,
    generatedBy,
    subtitle: `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} | Printed ${await printouts.today()}`,
    filters: [
      { label: 'Search', value: search },
      { label: 'Status', value: status === 'active' ? 'Active only' : status === 'inactive' ? 'Inactive only' : 'All' },
    ],
    table: { columns, rows: tableRows },
  };
  // up to seven columns fit a portrait page, as D3's sample; more print landscape
  const buffer = await printouts.renderPdf('static-table-list', data, { landscape: columns.length > 7 });
  return { buffer, fileName: `OIS_${slug}_list.pdf` };
}

module.exports = { printList };
