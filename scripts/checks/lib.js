'use strict';

/*
 * What the rule checks share (C1): the repository root, git, the commit range a branch is checked over, and the
 * way a check reports. Plain Node and git only, so every check runs on a laptop as it does in CI.
 *
 * The range: the branch's own commits, from where it left master to HEAD.
 *   CHECK_BASE=<ref>    checks from that ref instead (for example CHECK_BASE=HEAD~3)
 *   CHECK_BEFORE=<sha>  CI passes the commit the push started from; on master itself (where the branch's own commits
 *                       are none) the range is that push: <sha>..HEAD, or HEAD's first parent when there is none.
 */
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const MASTER = 'master';

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
}

function tryGit(args) {
  try { return git(args).trim(); } catch (_) { return ''; }
}

const ZEROS = /^0+$/;

/** The master to compare with: origin's when it is there (CI), the local branch otherwise. */
function masterRef() {
  if (tryGit(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${MASTER}`])) return `origin/${MASTER}`;
  if (tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${MASTER}`])) return MASTER;
  return '';
}

function currentBranch() {
  return process.env.GITHUB_REF_NAME || tryGit(['rev-parse', '--abbrev-ref', 'HEAD']);
}

/** The commit the branch is checked from: { base, how }. base is '' when the range is empty or unknown. */
function baseRef() {
  if (process.env.CHECK_BASE) return { base: process.env.CHECK_BASE, how: `CHECK_BASE=${process.env.CHECK_BASE}` };
  const master = masterRef();
  const onMaster = currentBranch() === MASTER;
  if (!onMaster && master) {
    const mb = tryGit(['merge-base', 'HEAD', master]);
    if (mb) return { base: mb, how: `where the branch left ${master}` };
  }
  const before = process.env.CHECK_BEFORE || '';
  if (before && !ZEROS.test(before) && tryGit(['rev-parse', '--verify', '--quiet', `${before}^{commit}`])) {
    return { base: before, how: 'the commits of this push' };
  }
  const parent = tryGit(['rev-parse', '--verify', '--quiet', 'HEAD^1']);
  return parent ? { base: parent, how: 'the last commit' } : { base: '', how: 'no earlier commit' };
}

/** Tracked files (paths relative to the root, forward slashes). */
function trackedFiles(prefix) {
  const out = git(['ls-files', '-z', ...(prefix ? ['--', prefix] : [])]);
  return out.split('\0').filter(Boolean);
}

/**
 * A check's result. Each check calls report(name, problems, passedNote) at its end: it prints the problems (or the
 * passed line) and exits 1 when there are problems. run-all.js reads the same lines.
 */
function report(name, problems, passedNote = '') {
  if (problems.length) {
    console.log(`${name}: FAILED`);
    for (const p of problems) console.log(`  - ${p}`);
    process.exit(1);
  }
  console.log(`${name}: passed${passedNote ? ` (${passedNote})` : ''}`);
  process.exit(0);
}

module.exports = { ROOT, MASTER, currentBranch, git, tryGit, masterRef, baseRef, trackedFiles, report };
