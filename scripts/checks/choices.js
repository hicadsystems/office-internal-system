#!/usr/bin/env node
'use strict';

/*
 * public/js/core/choices.js is never edited (owner's rule 5): the committed file must be identical to master's.
 *
 *   node scripts/checks/choices.js
 *
 * Compares HEAD's committed file with master's (origin/master when it is there). On master itself it compares with
 * the commit the range starts from (scripts/checks/lib.js). Exit code 0 when they match, 1 otherwise.
 */
const { MASTER, currentBranch, tryGit, masterRef, baseRef, report } = require('./lib');

const FILE = 'public/js/core/choices.js';
const master = masterRef();
let against = master;
if (!master || currentBranch() === MASTER) against = baseRef().base;

if (!against) report('choices.js', [], 'nothing to compare with');
const problems = [];
const blob = (ref) => tryGit(['rev-parse', '--verify', '--quiet', `${ref}:${FILE}`]);
const ours = blob('HEAD');
const theirs = blob(against);
if (!ours && theirs) problems.push(`${FILE} was deleted: it is never edited or removed (owner's rule 5)`);
else if (ours && theirs && ours !== theirs) {
  const stat = tryGit(['diff', '--numstat', against, 'HEAD', '--', FILE]).split('\t').slice(0, 2).join(' added, ');
  problems.push(`${FILE} differs from ${against} (${stat} removed lines): it is never edited (owner's rule 5); restore it with git checkout ${against} -- ${FILE}`);
}
report('choices.js', problems, `identical to ${against}`);
