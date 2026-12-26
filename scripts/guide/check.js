#!/usr/bin/env node
'use strict';

/*
 * npm run guide:check: the chapters in docs/manual against the app (docs/manual/README.md says how to write one).
 *
 * It fails (exit 1) on
 *   - a mistake in a chapter, found by the parser the server uses: its format, a slug used twice, a link or a `needs`
 *     that names nothing, a picture without its spec;
 *   - a screen of the app (public/js/core/nav.js) that no section describes, unless it is in NOT_WRITTEN below;
 *   - a screen in NOT_WRITTEN that has its section now, or is no screen any more: take it off the list;
 *   - a picture whose file is not there, and a file in docs/manual/img that no picture uses.
 * It also names the pictures whose screen changed since they were taken (npm run guide:shots -- --stale). That is not a
 * failure: a screen's code can change without its look.
 */
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

/** The screens whose sections are still to be written (package G2). Each comes off as its section is written; at the end the list is empty. */
const NOT_WRITTEN = [
  'dashboard.home',
  'projects.list', 'projects.clients', 'projects.works-done',
  'hosting.servers', 'hosting.domains',
  'vault.secrets', 'vault.company', 'vault.offboarding', 'imports.secrets', 'vault.operations',
  'tasks.board', 'tasks.list',
  'sprints.backlog',
  'time.mine', 'time.team',
  'billing.invoices', 'billing.rates',
  'tables.project-statuses', 'tables.project-types', 'tables.engagement-types', 'tables.environment-types', 'tables.deployment-statuses',
  'tables.tech-stack', 'tables.task-statuses', 'tables.task-types', 'tables.task-priorities', 'tables.payment-methods',
  'admin.users', 'admin.roles', 'admin.audit', 'imports.clients', 'admin.settings',
];

const { chapters, problems: found } = lib.store.get({ quiet: true });
const problems = [...found];

const written = new Set(chapters.flatMap((c) => c.sections.map((s) => s.screen)).filter(Boolean));
const screens = lib.nav.screens();
screens.forEach((s) => { if (!written.has(s) && !NOT_WRITTEN.includes(s)) problems.push(`the screen ${s} has no section: write "## Title {#chapter-words screen=${s}}" in its chapter`); });
NOT_WRITTEN.forEach((s) => {
  if (written.has(s)) problems.push(`the screen ${s} has its section: take it off NOT_WRITTEN in scripts/guide/check.js`);
  else if (!screens.has(s)) problems.push(`NOT_WRITTEN in scripts/guide/check.js names ${s}, which is no screen in public/js/core/nav.js`);
});

const old = [];
const used = new Set();
chapters.forEach((c) => {
  if (Object.keys(c.shots).length) used.add(`${c.slug}/shots.json`);
  Object.values(c.shots).forEach((spec) => {
    lib.filesOf(c.slug, spec.id, spec.devices).forEach((f) => used.add(`${c.slug}/${path.basename(f)}`));
    const missing = lib.missingFiles(c.slug, spec);
    if (missing.length) problems.push(`${c.file}: picture ${spec.id} is not taken (npm run guide:shots -- --shot ${spec.id}): ${missing.length} file(s) missing`);
    else if (lib.isStale(c.slug, spec)) old.push(`${c.slug}/${spec.id}`);
  });
});
if (fs.existsSync(lib.IMG)) {
  fs.readdirSync(lib.IMG, { withFileTypes: true }).filter((d) => d.isDirectory()).forEach((d) => fs.readdirSync(path.join(lib.IMG, d.name)).forEach((f) => {
    if (!used.has(`${d.name}/${f}`)) problems.push(`docs/manual/img/${d.name}/${f} is used by no picture: delete it`);
  }));
}

const count = (list, of) => list.reduce((n, x) => n + of(x), 0);
console.log(`guide:check: ${chapters.length} chapter(s), ${count(chapters, (c) => c.sections.length)} sections, ${count(chapters, (c) => count(c.sections, (s) => s.tasks.length))} tasks, ${count(chapters, (c) => Object.keys(c.shots).length)} pictures; ${NOT_WRITTEN.length} screen(s) still to be written (G2)`);
if (old.length) console.log(`  ${old.length} picture(s) whose screen changed since they were taken (npm run guide:shots -- --stale): ${old.join(', ')}`);
if (problems.length) {
  console.error(`  ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('guide:check passed');
