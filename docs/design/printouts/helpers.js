'use strict';
/* Handlebars helpers for the printouts (from CIRERMS). P1 carries these over to the app's renderer unchanged.
   Dates are written dd/mm/yyyy, empty details "N/A" (facts) or "-" (tables), numbers with thousands separators. */

function esc(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function dmy(v) {
  if (!v) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
}

function dmyTime(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : dmy(v);
}

function num(v, digits = 0) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/* money: whole minor units (kobo) in, "1,768,000.00" out; integers only, never a float */
function money(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isInteger(n)) return String(v);
  const a = Math.abs(n);
  return `${n < 0 ? '-' : ''}${Math.floor(a / 100).toLocaleString('en-GB')}.${String(a % 100).padStart(2, '0')}`;
}

/* minutes in, "h:mm" out */
function hm(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return Number.isInteger(n) ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : String(v);
}

function formatValue(v, kind) {
  if (v === null || v === undefined || v === '') return '';
  if (kind === 'money') return money(v);
  if (kind === 'hours') return hm(v);
  if (kind === 'date') return dmy(v);
  if (kind === 'num') return num(v);
  if (kind === 'yesno') return v === true || v === 1 || v === 'Yes' ? 'Yes' : 'No';
  if (kind === 'datetime') return dmyTime(v);
  return String(v);
}

module.exports = function register(Handlebars) {
  const SafeString = Handlebars.SafeString;
  Handlebars.registerHelper('date', (v) => dmy(v) || '-');
  Handlebars.registerHelper('datetime', (v) => dmyTime(v));
  Handlebars.registerHelper('num', (v, d) => num(v, typeof d === 'number' ? d : 0));
  Handlebars.registerHelper('len', (a) => (Array.isArray(a) ? a.length : 0));
  Handlebars.registerHelper('add', (a, b) => Number(a) + Number(b));
  Handlebars.registerHelper('eq', (a, b) => a === b);
  Handlebars.registerHelper('upper', (v) => String(v || '').toUpperCase());
  Handlebars.registerHelper('money', (v) => money(v));
  Handlebars.registerHelper('hm', (v) => hm(v));

  /* the sprint report's burndown: points left a day against the ideal straight line, as an SVG */
  Handlebars.registerHelper('burndown', (burn, labels) => {
    const W = 640; const H = 130; const L = 34; const R = 12; const T = 10; const B = 24;
    const n = labels.length - 1; const max = Math.max(...burn, 1);
    const x = (i) => L + ((W - L - R) * i) / n; const y = (v) => T + (H - T - B) * (1 - v / max);
    const grid = [0, Math.round(max / 2), max].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#cfdedc" stroke-width="0.8"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" font-size="8" fill="#4a5a63">${v}</text>`).join('');
    const xl = labels.map((l, i) => (i % 2 === 0 || i === n ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="8" fill="#4a5a63">${esc(l)}</text>` : '')).join('');
    const ideal = `<line x1="${x(0)}" y1="${y(max)}" x2="${x(n)}" y2="${y(0)}" stroke="#4a5a63" stroke-width="1" stroke-dasharray="4 3"/>`;
    const pts = burn.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    const dots = burn.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="2.4" fill="#5fd0c6" stroke="#0f333d" stroke-width="1"/>`).join('');
    return new SafeString(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Burndown">${grid}${xl}${ideal}<polyline points="${pts}" fill="none" stroke="#0f333d" stroke-width="2"/>${dots}</svg>`);
  });

  /* a fact's value: "N/A" when empty */
  Handlebars.registerHelper('factValue', (f) => {
    const v = formatValue(f.value, f.kind);
    return new SafeString(v === '' ? '<dd class="empty">N/A</dd>' : `<dd${f.kind === 'code' ? ' style="font-family:var(--font-mono)"' : ''}>${esc(v)}</dd>`);
  });

  /* one table row's cells; columns: { key, label, kind: text|code|name|num|date|ctr|yesno|flag|index|check|fill, w, nowrap } */
  Handlebars.registerHelper('rowCells', (row, columns, index, rows) => {
    // the row's number among the rows that are not group headings
    const no = Array.isArray(rows) ? rows.slice(0, index + 1).filter((r) => !r.group).length : index + 1;
    const cells = columns.map((c) => {
      const kind = c.kind || 'text';
      if (kind === 'check') return '<td class="ctr"><span class="checkbox"></span></td>';
      if (kind === 'fill') return '<td></td>';
      let v = '';
      if (kind === 'index') v = String(no);
      else v = formatValue(row[c.key], kind);
      const cls = [kind === 'num' || kind === 'money' || kind === 'hours' ? 'num' : '', kind === 'ctr' || kind === 'yesno' || kind === 'index' ? 'ctr' : '',
        kind === 'code' ? 'code' : '', kind === 'name' ? 'name' : '', kind === 'date' || kind === 'datetime' ? 'date' : '', kind === 'flag' ? 'flag' : '',
        ['bad', 'warn', 'good'].includes(row[`${c.key}Tone`]) ? row[`${c.key}Tone`] : '',
        c.nowrap ? 'nowrap' : '', v === '' ? 'empty' : ''].filter(Boolean).join(' ');
      return `<td class="${cls}">${v === '' ? '-' : esc(v)}</td>`;
    });
    return new SafeString(cells.join(''));
  });

  /* the totals row: the label in the first cell it names, figures under their columns */
  Handlebars.registerHelper('totalCells', (totals, columns) => new SafeString(columns.map((c) => {
    const v = totals[c.key];
    const cls = ['num', 'money', 'hours'].includes(c.kind) ? 'num' : '';
    return `<td class="${cls}">${v === undefined || v === null ? '' : esc(formatValue(v, c.kind))}</td>`;
  }).join('')));

  Handlebars.registerHelper('headCells', (columns) => new SafeString(columns.map((c) => {
    const cls = ['num', 'money', 'hours'].includes(c.kind) ? 'num' : c.kind === 'ctr' || c.kind === 'yesno' || c.kind === 'index' ? 'ctr' : '';
    const w = c.w ? ` style="width:${esc(c.w)}"` : '';
    return `<th class="${cls}"${w}>${esc(c.label)}</th>`;
  }).join('')));
};
module.exports.dmy = dmy;
module.exports.dmyTime = dmyTime;
module.exports.money = money;
module.exports.hm = hm;
