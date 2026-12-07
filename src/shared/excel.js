'use strict';

/*
 * Excel and CSV, shared by every module's exports (WP12) and imports (WP5). From CIRERMS's
 * shared/excel.js, with its ratings sheets left behind: what stays is the generic part.
 *
 *   buildWorkbook({ sheet, columns, rows })   an .xlsx buffer: a bold header row, frozen, one row per record
 *   buildCsv({ columns, rows })               a CSV string (UTF-8 with a byte-order mark, for Excel)
 *   cellText(value)                           a cell's value as plain text (rich text, formulas, links, dates)
 *
 * columns: [{ key, header, width? }]. A value that starts with = + - @ is prefixed with ' so a spreadsheet never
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
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width || 20 }));
  styleHeaderRow(ws.getRow(1));
  for (const r of rows) {
    const out = {};
    for (const c of columns) out[c.key] = safe(r[c.key]);
    ws.addRow(out);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function csvCell(value) {
  const v = safe(value);
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv({ columns, rows }) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c.key])).join(','));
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
