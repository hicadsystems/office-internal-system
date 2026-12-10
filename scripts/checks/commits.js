#!/usr/bin/env node
'use strict';

/*
 * The branch's commit messages (owner's rule 3): no Co-Authored-By line, no session line or link, and no forbidden
 * tool name.
 *
 *   FORBIDDEN_WORDS="word1,word2" node scripts/checks/commits.js
 *
 * The forbidden names come only from FORBIDDEN_WORDS (in CI, the repository variable the owner sets), comma or
 * newline separated, matched as whole words in any case: they are never written in this code. In CI an empty
 * FORBIDDEN_WORDS fails the check (the rule would go unchecked without anyone seeing); on a laptop it is skipped
 * with a note. The commits checked are the branch's own (scripts/checks/lib.js, CHECK_BASE to change them).
 * A failure names the commit and the line, and the forbidden word only by its place in the list.
 * Exit code 0 when every message holds, 1 otherwise.
 */
const { git, baseRef, report } = require('./lib');

const { base, how } = baseRef();
const range = base ? `${base}..HEAD` : 'HEAD';
const raw = git(['log', '--format=%h%x00%B%x1e', range, ...(base ? [] : ['-1'])]);
const commits = raw.split('\x1e').map((c) => c.replace(/^\s+/, '')).filter(Boolean).map((c) => {
  const [sha, body = ''] = c.split('\0');
  return { sha, lines: body.split(/\r?\n/) };
});

const words = (process.env.FORBIDDEN_WORDS || '').split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRes = words.map((w) => new RegExp(`(?<![\\p{L}\\p{N}_])${escape(w)}(?![\\p{L}\\p{N}_])`, 'iu'));

const RULES = [
  { why: 'a Co-Authored-By line', re: /^\s*co-?authored-?by\s*:/i },
  { why: 'a session line', re: /^\s*[\w-]*session[\w-]*\s*:/i },
  { why: 'a session link', re: /https?:\/\/\S*\/session[s]?[_/-]?\w+|https?:\/\/\S*[?&]session(_id)?=/i },
];

const problems = [];
if (!words.length && process.env.GITHUB_ACTIONS) {
  problems.push('the repository variable FORBIDDEN_WORDS is empty: the owner sets it (Settings > Secrets and variables > Actions > Variables), or the forbidden names go unchecked');
}
for (const { sha, lines } of commits) {
  lines.forEach((line, i) => {
    for (const r of RULES) if (r.re.test(line)) problems.push(`commit ${sha}, line ${i + 1}: ${r.why}: "${line.trim().slice(0, 80)}"`);
    wordRes.forEach((re, n) => {
      if (re.test(line)) problems.push(`commit ${sha}, line ${i + 1}: forbidden word #${n + 1} of FORBIDDEN_WORDS`);
    });
  });
}

const note = `${commits.length} commit(s), ${how}${words.length ? `, ${words.length} forbidden word(s)` : ', FORBIDDEN_WORDS not set: names not checked'}`;
if (problems.length) problems.push(`fix the message with git rebase -i ${base || 'HEAD~1'} (reword), then push again`);
report('commits', problems, note);
