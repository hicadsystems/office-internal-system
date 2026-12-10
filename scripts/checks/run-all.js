#!/usr/bin/env node
'use strict';

/*
 * Every rule check, one after the other, with one summary (C1). CI's first job runs this; run it on a laptop before
 * pushing too:
 *
 *   npm run checks                         # FORBIDDEN_WORDS="..." npm run checks to check the names as well
 *
 * Runs scripts/checks/{colours,choices,files,commits,secrets,design}.js, each on its own, so one failing does not hide
 * another. Prints each result; in CI it also writes a table of them to the run's summary page
 * (GITHUB_STEP_SUMMARY), so which check failed and why is readable without opening the logs.
 * Exit code 0 when every check passes, 1 otherwise.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const CHECKS = [
  { name: 'Colours', file: 'colours.js', rule: 'No white, hex, rgb() or palette colour in public/' },
  { name: 'choices.js', file: 'choices.js', rule: 'public/js/core/choices.js identical to master' },
  { name: 'Files', file: 'files.js', rule: 'No .env, key file, backup or dump in the tree' },
  { name: 'Commit messages', file: 'commits.js', rule: 'No Co-Authored-By, session line or forbidden name' },
  { name: 'Secrets', file: 'secrets.js', rule: 'No credential in the branch\'s changes' },
  { name: 'Design', file: 'design.js', rule: 'Colours only in docs/design/tokens.css; one mark' },
];

const results = CHECKS.map((c) => {
  const started = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, c.file)], { encoding: 'utf8', env: process.env });
  const output = `${r.stdout || ''}${r.stderr || ''}`.trim();
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name}  (${Date.now() - started} ms)`);
  console.log(output.split('\n').map((l) => `      ${l}`).join('\n'));
  return { ...c, ok, output };
});

const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} of ${results.length} checks failed: ${failed.map((f) => f.name).join(', ')}` : `\nAll ${results.length} checks passed`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const cell = (s) => s.replace(/\|/g, '\\|').replace(/\n/g, '<br>');
  const problems = (out) => out.split('\n').filter((l) => /^\s+- /.test(l)).map((l) => l.trim().slice(2));
  let md = `## Rule checks: ${failed.length ? `${failed.length} failed` : 'all passed'}\n\n| Check | Rule | Result |\n|---|---|---|\n`;
  for (const r of results) {
    const p = problems(r.output);
    const detail = r.ok ? 'passed' : `**failed**: ${p.slice(0, 8).map((x) => `\`${x.replace(/`/g, "'")}\``).join('<br>')}${p.length > 8 ? `<br>…and ${p.length - 8} more (see the log)` : ''}`;
    md += `| ${r.ok ? '✅' : '❌'} ${r.name} | ${cell(r.rule)} | ${cell(detail)} |\n`;
  }
  if (failed.length) md += '\nThe walkthroughs did not run: they start once every rule check passes.\n';
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
}

process.exit(failed.length ? 1 : 0);
