'use strict';

/*
 * Excel and CSV, shared by every module's exports (WP12) and imports (WP5). From CIRERMS's
 * shared/excel.js, with its ratings sheets left behind: what stays is the generic part.
 *
 *   buildWorkbook({ sheet, columns, rows })   an .xlsx buffer: a bold header row, frozen, one row per record
 *   buildCsv({ columns, rows })               a CSV string (UTF-8 with a byte-order mark, for Excel)
 *   cellText(value)                           a cell's value as plain text (rich text, formulas, links, dates)
 *
 * columns: [{ key, header, width?, kind? }]. `kind` (WP12) says what a value is, so a spreadsheet can sort and add it:
 *   'date'      'yyyy-mm-dd'        a real date shown dd/mm/yyyy in Excel; yyyy-mm-dd in a CSV, which every locale reads alike
 *   'datetime'  'yyyy-mm-ddThh:mm'  the same with its time (already in the company's time zone)
 *   'money'     whole minor units   a number with two decimals; no fraction is ever worked out in JavaScript
 * A value that starts with = + - @ is prefixed with ' so a spreadsheet never
 * runs it as a formula (CSV injection). Never pass a secret: exports never carry one.
 */
const ExcelJS = require('exceljs');

const FORMULA_START = /^[=+\-@\t\r]/;

function safe(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  const s = String(value);
  return FORMULA_START.test(s) ? `'${s}` : s;
}

const KINDS = {
  date: { width: 13, numFmt: 'dd/mm/yyyy', cell: (v) => new Date(`${v}T00:00:00Z`), text: (v) => String(v) },
  datetime: { width: 18, numFmt: 'dd/mm/yyyy hh:mm', cell: (v) => new Date(`${v}:00Z`), text: (v) => String(v).replace('T', ' ') },
  money: { width: 16, numFmt: '#,##0.00', cell: (v) => Number(decimal(v)), text: decimal },
};

/** Whole minor units as text with two decimals: 125050 is '1250.50'. */
function decimal(minor) {
  if (!Number.isSafeInteger(minor)) throw new Error(`Not an amount in whole minor units: ${minor}`);
  const a = Math.abs(minor);
  return `${minor < 0 ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

const isEmpty = (v) => v === null || v === undefined || v === '';

function styleHeaderRow(row) {
  row.font = { bold: true };
  row.alignment = { vertical: 'middle' };
  row.eachCell((cell) => {
    cell.border = { bottom: { style: 'thin' } };
  });
}

async function buildWorkbook({ sheet = 'Sheet 1', columns, rows }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Office Internal System';
  wb.created = new Date();
  const ws = wb.addWorksheet(String(sheet).slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columns.map((c) => {
    const kind = KINDS[c.kind];
    return { header: c.header, key: c.key, width: c.width || (kind ? kind.width : 20), ...(kind ? { style: { numFmt: kind.numFmt } } : {}) };
  });
  styleHeaderRow(ws.getRow(1));
  for (const r of rows) {
    const out = {};
    for (const c of columns) out[c.key] = c.kind && !isEmpty(r[c.key]) ? KINDS[c.kind].cell(r[c.key]) : safe(r[c.key]);
    ws.addRow(out);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function csvCell(value, kind) {
  if (kind && !isEmpty(value)) return KINDS[kind].text(value);
  const v = safe(value);
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv({ columns, rows }) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c.key], c.kind)).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** A cell's value as plain text, for imports. */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((t) => t.text).join('').trim();
    if (value.text !== undefined) return String(value.text).trim();
    if (value.result !== undefined) return cellText(value.result);
    return '';
  }
  return String(value).trim();
}

module.exports = { buildWorkbook, buildCsv, cellText };
