#!/usr/bin/env node
'use strict';

/*
 * A secret scan of the branch's changes (owner's rule 6: a real credential lives only in the vault).
 *
 *   node scripts/checks/secrets.js
 *
 * Reads the lines the branch adds (git diff from where it left master, scripts/checks/lib.js; CHECK_BASE to change
 * it) and fails on anything that looks like a credential:
 *   - everywhere: a private key block; a vault key file's body; a provider token (GitHub, AWS, Slack, Stripe, Google,
 *     "sk-" API keys); a JSON Web Token; a URL carrying a password;
 *   - outside tests/, src/db/seeds/demo/ and docs/design/ (the demo; their values are invented): a 64-hex string (the vault or backup key's
 *     shape); a quoted value given to a password, secret, token or key name; in a .env-style file, a value for such
 *     a name that is not an obvious placeholder.
 * A finding names the file, the line and the kind; the value itself is never printed.
 * package-lock.json is not scanned (its hashes are not secrets). Exit code 0 when nothing is found, 1 otherwise.
 */
const { git, baseRef, report } = require('./lib');

const PLACEHOLDER = /^(|change_?me|changeme|replace[-_].*|your[-_].*|example.*|xxx+|\*+|<[^>]*>|\$\{[^}]*\}|\{\{[^}]*\}\}|process\.env.*|password|secret|redacted|dummy|test|none|null|undefined|false|true)$/i;
const SENSITIVE_NAME = '(?:[A-Za-z0-9_]*(?:password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|backup[_-]?key|vault[_-]?key|client[_-]?secret))';

const ALWAYS = [
  { why: 'a private key', re: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/ },
  { why: 'a vault key file', re: /"keys"\s*:\s*\{\s*"\d+"\s*:\s*"[0-9a-f]{64}"/i },
  { why: 'a GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/ },
  { why: 'an AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { why: 'a Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { why: 'a Stripe key', re: /\b[rs]k_live_[A-Za-z0-9]{16,}/ },
  { why: 'a Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { why: 'an API key', re: /\bsk-(?:[A-Za-z0-9]+-)*[A-Za-z0-9_]{24,}/ },
  { why: 'a JSON Web Token', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { why: 'a URL with a password', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/'"`]+:([^\s@/'"`]{3,})@/i, value: 1 },
];
const OUTSIDE_TESTS = [
  { why: 'a 64-hex key', re: /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/i },
  { why: 'a hard-coded credential', re: new RegExp(`(?<![\\w-])${SENSITIVE_NAME}\\b["']?\\s*[:=]\\s*(['"\`])([^'"\`\\s#.][^'"\`\\s]{7,})\\1`, 'i'), value: 2, strong: true },
];
const ENV_LINE = new RegExp(`^\\s*(?:export\\s+)?${SENSITIVE_NAME}\\s*=\\s*['"]?([^'"#\\s]*)`, 'i');

// a value worth flagging: at least two of lower case, upper case, digits and symbols (not a word or a version)
const looksSecret = (v) => [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(v)).length >= 2 && !/^[\^~>=<]?\d+(\.\d+)*/.test(v);
const INVENTED = /^(tests\/|src\/db\/seeds\/demo\/|docs\/design\/)/;

const { base, how } = baseRef();
const problems = [];
let added = 0;
if (base) {
  const diff = git(['diff', '--unified=0', '--no-color', '--no-ext-diff', '--diff-filter=AMR', base, 'HEAD', '--', '.', ':(exclude)package-lock.json']);
  let file = '';
  let lineNo = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) { file = line.slice(4).replace(/^b\//, ''); continue; }
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) { lineNo = Number(hunk[1]); continue; }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    const text = line.slice(1);
    added += 1;
    const invented = INVENTED.test(file);
    const envFile = /(^|\/)\.env(\.[^/]*)?$/.test(file);
    const rules = invented ? ALWAYS : [...ALWAYS, ...OUTSIDE_TESTS];
    for (const r of rules) {
      const m = text.match(r.re);
      if (m && !(r.value && PLACEHOLDER.test(m[r.value])) && !(r.strong && !looksSecret(m[r.value]))) { problems.push(`${file}:${lineNo}: ${r.why}`); break; }
    }
    if (envFile && !invented) {
      const m = text.match(ENV_LINE);
      if (m && !PLACEHOLDER.test(m[1])) problems.push(`${file}:${lineNo}: a value for a secret setting (leave it empty or a placeholder)`);
    }
    lineNo += 1;
  }
}

if (problems.length) problems.push('a real credential goes only in the vault: remove it, rewrite the commit that added it, and change the credential (it has left your machine)');
report('secrets', problems, base ? `${added} added line(s), ${how}` : 'no earlier commit to compare with');
