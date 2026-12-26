#!/usr/bin/env node
/*
 * Builds public/assets/icons.svg: one SVG sprite holding only the icons the
 * frontend uses, taken from Lucide (lucide-static, a dev dependency). Nothing
 * is fetched at run time; the sprite is committed like css/output.css.
 *
 * Use an icon in HTML:  <svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#search"></use></svg>
 * or in JS:             icon('search') from js/core/icons.js
 *
 * To add one: put its Lucide name (https://lucide.dev/icons) in ICONS and run
 * `npm run icons:build`.
 */
const fs = require('fs');
const path = require('path');

const ICONS = [
  // shell and navigation
  'house', 'layout-dashboard', 'layout-grid', 'menu', 'panel-left', 'panel-left-close', 'panel-left-open',
  'search', 'bell', 'log-out', 'log-in', 'circle-user', 'ellipsis', 'ellipsis-vertical',
  'chevron-down', 'chevron-up', 'chevron-left', 'chevron-right', 'arrow-left',
  // modules (sidebar)
  'users', 'user', 'user-round', 'user-plus', 'folder-kanban', 'building-2', 'list-checks', 'server', 'globe',
  'clipboard-check', 'book-open',
  // actions
  'plus', 'pencil', 'trash-2', 'eye', 'copy', 'printer', 'download', 'wifi-off', 'upload', 'refresh-cw',
  'funnel', 'sliders-horizontal', 'x', 'check',
  // files and documents
  'file-text', 'file-spreadsheet', 'folder-open', 'list',
  // status and feedback
  'info', 'circle-alert', 'circle-check', 'triangle-alert', 'lock', 'shield-check', 'loader-circle', 'calendar',
  // administration and the session lock
  'database', 'chart-column', 'shield-user', 'key-round', 'history', 'eye-off', 'lock-keyhole', 'lock-keyhole-open', 'rotate-ccw',
  // accounts and security (WP1): two-step sign-in, Forgot Password, Reset 2FA
  'smartphone', 'mail', 'arrow-right', 'shield-alert',
  // Static Tables (WP2): the colour swatches and the Production pill
  'palette', 'shield',
  // projects (WP3): Legacy stubs, repos, the stack, links, members, client contacts
  'archive', 'git-branch', 'star', 'layers', 'link', 'unlink', 'user-minus', 'phone', 'external-link',
  // hosting (WP4): Log Deployment, the expiry pills, Mark Renewed
  'rocket', 'clock', 'calendar-check',
  // imports (WP5): Choose File and Import
  'file-up', 'file-check',
  // the vault (WP6): the cPanel template, Mark Rotated, Grant Access, the Offboarding Report
  'panels-top-left', 'rotate-cw', 'shield-plus', 'user-round-x',
  // vault operations (WP7): Import Passwords' column map and import, the restore drill's history and result
  'columns-3', 'file-lock-2', 'database-backup', 'circle-x',
  // tasks (WP8): the card's type icons, Move, subtasks, comments, the board, mentions, an urgent priority
  'sparkles', 'bug', 'wrench', 'life-buoy', 'move', 'list-tree', 'message-square', 'kanban', 'send', 'at-sign', 'flag',
  // sprints (WP9): the rail's Backlog and Sprints, a row's grip, Start, the backlog
  'iteration-ccw', 'grip-vertical', 'play', 'inbox',
  // time (WP10): the rail's My Time and Team Time, the timer's Stop, Team Time's note of time not yet invoiced
  'timer', 'users-round', 'square', 'hourglass',
  // billing (WP11): the rail's Invoices and Rates and Billing Details, Record Payment, Void, Issue
  'receipt', 'landmark', 'banknote', 'ban', 'file-check-2',
  // the dashboard (WP12): Renewals Due, My Overdue Tasks, Overdue Invoices
  'calendar-clock', 'alarm-clock', 'receipt-text',
  // the user guide (G1): the tip under the chapters, a picture not taken yet
  'keyboard', 'image',
  // light and dark
  'sun', 'moon',
];

const SRC = path.join(__dirname, '..', 'node_modules', 'lucide-static', 'icons');
const OUT = path.join(__dirname, '..', 'public', 'assets', 'icons.svg');
const version = require('lucide-static/package.json').version;

const symbols = ICONS.map((name) => {
  const file = path.join(SRC, `${name}.svg`);
  if (!fs.existsSync(file)) throw new Error(`No Lucide icon named "${name}" (lucide-static ${version})`);
  const svg = fs.readFileSync(file, 'utf8');
  const inner = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'))
    .split('\n').map((l) => l.trim()).filter(Boolean).join('');
  // Lucide draws with strokes; the group carries its stroke settings so the sprite needs no CSS.
  return `<symbol id="${name}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></symbol>`;
});

const sprite = [
  `<!-- Lucide icons v${version}, ISC License, Copyright (c) Lucide Icons and Contributors. Built by scripts/build-icons.js: do not edit. -->`,
  '<svg xmlns="http://www.w3.org/2000/svg">',
  ...symbols,
  '</svg>',
  '',
].join('\n');

fs.writeFileSync(OUT, sprite);
console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${ICONS.length} icons from lucide-static ${version}`);
