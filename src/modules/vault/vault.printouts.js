'use strict';

/*
 * The vault's printout and export (WP6), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printOffboarding(userId, generatedBy)   D3's `offboarding-checklist`, CONFIDENTIAL: the person, the summary and
 *                                           every secret they revealed (label, where it lives, template, last
 *                                           revealed, rotated since) with a Done tick column; not paged
 *   exportOffboarding(userId)               the same rows as an Excel file (owner, 17/12/2026: as the brief says)
 *
 * Built from the service's data (the audit trail's REVEAL rows). NEVER a value: only each secret's label and scope.
 */
const printouts = require('../../shared/printouts');
const settings = require('../../shared/settings');
const { buildWorkbook } = require('../../shared/excel');
const service = require('./vault.service');

const safeName = (s) => String(s || 'person').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'person';
const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const roleWord = (r) => (r === 'lead' ? 'lead' : 'member');

/** An ISO time as 'yyyy-mm-ddThh:mm' in the company's time zone (system.time_zone), as the templates print it. */
async function zoned(value) {
  if (!value) return '';
  const timeZone = await settings.get('system.time_zone');
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

const sinceText = async (row) => (row.rotatedSince ? `Yes, ${dmy(await zoned(row.lastRotatedAt))}` : 'No');

async function printOffboarding(userId, generatedBy) {
  const { who, rows, summary } = await service.offboardingAll(userId);
  const p = who.person;
  const tableRows = [];
  for (const r of rows) {
    tableRows.push({
      label: r.secret.wipedAt ? `${r.secret.label} (wiped)` : r.secret.label,
      scope: r.secret.scope.label,
      type: r.secret.template.label,
      at: await zoned(r.lastRevealedAt),
      since: await sinceText(r),
      sinceTone: r.rotatedSince ? 'good' : 'bad',
    });
  }
  const data = {
    title: `Offboarding Checklist: ${p.fullName}`,
    marking: 'CONFIDENTIAL',
    generatedBy,
    orientation: 'portrait',
    subtitle: `Every secret this person revealed | Printed ${await printouts.today()}`,
    summary: [
      { label: 'Secrets Revealed', value: String(summary.revealed) },
      { label: 'Rotated Since', value: String(summary.rotated) },
      { label: 'To Change', value: String(summary.toChange), ...(summary.toChange ? { tone: 'bad' } : {}) },
    ],
    facts: [
      { label: 'Person', value: p.fullName },
      { label: 'Username', value: p.username },
      { label: 'Role', value: p.role },
      { label: 'Status', value: p.active ? 'Active' : 'Inactive' },
      { label: 'Projects', value: who.projects.map((x) => `${x.name} (${roleWord(x.role)})`).join(', ') || 'None' },
      { label: 'Grants', value: who.grants.length ? who.grants.join(', ') : 'None open' },
    ],
    table: {
      columns: [
        { label: 'No', kind: 'index', w: '5%' },
        { label: 'Secret', key: 'label', kind: 'name', w: '29%' },
        { label: 'Where It Lives', key: 'scope', w: '22%' },
        { label: 'Template', key: 'type', w: '10%' },
        { label: 'Last Revealed', key: 'at', kind: 'datetime', w: '14%' },
        { label: 'Rotated Since', key: 'since', w: '13%' },
        { label: 'Done', kind: 'check', w: '7%' },
      ],
      rows: tableRows,
      empty: `${p.fullName} has revealed no secret.`,
    },
    signatures: [{ role: 'Changed by', name: '' }, { role: 'Checked by (Administrator)', name: '' }],
  };
  const buffer = await printouts.renderPdf('offboarding-checklist', data);
  return { buffer, fileName: `OIS_offboarding_${safeName(p.username)}.pdf` };
}

async function exportOffboarding(userId) {
  const { who, rows } = await service.offboardingAll(userId);
  const out = [];
  for (const r of rows) {
    out.push({
      label: r.secret.label,
      scope: r.secret.scope.label,
      template: r.secret.template.label,
      revealed: (await zoned(r.lastRevealedAt)).replace('T', ' '),
      reveals: r.reveals,
      since: r.rotatedSince ? 'Yes' : 'No: change it',
      rotated: (await zoned(r.lastRotatedAt)).replace('T', ' '),
      wiped: r.secret.wipedAt ? 'Yes' : 'No',
    });
  }
  const buffer = await buildWorkbook({
    sheet: 'Offboarding',
    columns: [
      { key: 'label', header: 'Secret', width: 40 },
      { key: 'scope', header: 'Where It Lives', width: 34 },
      { key: 'template', header: 'Template', width: 12 },
      { key: 'revealed', header: 'Last Revealed', width: 18 },
      { key: 'reveals', header: 'Reveals', width: 10 },
      { key: 'since', header: 'Rotated Since', width: 16 },
      { key: 'rotated', header: 'Last Rotated', width: 18 },
      { key: 'wiped', header: 'Wiped', width: 8 },
    ],
    rows: out,
  });
  return { buffer, fileName: `OIS_offboarding_${safeName(who.person.username)}.xlsx` };
}

module.exports = { printOffboarding, exportOffboarding };
