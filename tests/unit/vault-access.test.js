'use strict';

/*
 * Unit tests of the vault's access table (src/modules/vault/vault.access.js; CONVENTIONS.md, The vault): every row,
 * with the lookups faked, so no database or key is needed.
 *
 *   node --test tests/unit/vault-access.test.js
 *
 * tests/e2e/vault-walkthrough.js runs it too, and proves the same table again through the API on the demo data.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeAccess } = require('../../src/modules/vault/vault.access');

// project 1: lead 10, member 11; project 2: lead 20, member 21. Nobody: 99. Administrator: 1.
// server 5 runs an active environment of project 1; server 6 runs nothing active.
const ROLES = { '10:1': 'lead', '11:1': 'member', '20:2': 'lead', '21:2': 'member' };
const SERVER_PROJECTS = { 5: [1], 6: [] };
// grants: member 11 to secret 101 (granted), to environment 31 (every secret of it); member 21 to nothing
const GRANTS = [{ userId: 11, secretId: 101 }, { userId: 11, environmentId: 31 }];

const access = makeAccess({
  roleOf: async (u, p) => ROLES[`${u}:${p}`] || null,
  serverProjectIds: async (s) => SERVER_PROJECTS[s] || [],
  activeGrant: async (u, s) => GRANTS.find((g) => g.userId === u && (g.secretId === s.id || (g.environmentId && g.environmentId === s.environmentId))) || null,
});

const ADMIN = { id: 1, fullAccess: true };
const LEAD = { id: 10 };
const MEMBER = { id: 11 };
const OTHER_LEAD = { id: 20 };
const NOBODY = { id: 99 };

const projectSecret = { id: 100, scopeType: 'project', projectId: 1 };
const stagingSecret = { id: 102, scopeType: 'environment', projectId: 1, environmentId: 30, isProduction: false };
const prodGranted = { id: 101, scopeType: 'environment', projectId: 1, environmentId: 32, isProduction: true };
const prodByEnvGrant = { id: 103, scopeType: 'environment', projectId: 1, environmentId: 31, isProduction: true };
const prodNotGranted = { id: 104, scopeType: 'environment', projectId: 1, environmentId: 32, isProduction: true };
const serverSecret = { id: 105, scopeType: 'server', serverId: 5 };
const idleServerSecret = { id: 106, scopeType: 'server', serverId: 6 };
const companySecret = { id: 107, scopeType: 'company' };
const wiped = { ...projectSecret, id: 108, wiped: true };

test('Administrator: every secret, company secrets included', async () => {
  for (const s of [projectSecret, stagingSecret, prodNotGranted, serverSecret, idleServerSecret, companySecret]) {
    assert.equal(await access.canSee(ADMIN, s), true, `secret ${s.id}`);
    assert.equal(await access.canReveal(ADMIN, s), true, `secret ${s.id}`);
  }
});

test('Project lead: all of that project\'s secrets, production included', async () => {
  for (const s of [projectSecret, stagingSecret, prodNotGranted, prodGranted]) assert.equal(await access.canSee(LEAD, s), true, `secret ${s.id}`);
  assert.equal(await access.canSee(OTHER_LEAD, projectSecret), false, 'not another project\'s');
  assert.equal(await access.canSee(OTHER_LEAD, prodNotGranted), false, 'not another project\'s production');
});

test('Project member: dev and staging secrets; production only through a grant', async () => {
  assert.equal(await access.canSee(MEMBER, projectSecret), true, 'the project\'s own');
  assert.equal(await access.canSee(MEMBER, stagingSecret), true, 'staging');
  assert.equal(await access.canSee(MEMBER, prodNotGranted), false, 'production without a grant');
  assert.equal(await access.canSee(MEMBER, prodGranted), true, 'production with a grant to the secret');
  assert.equal(await access.canSee(MEMBER, prodByEnvGrant), true, 'production with a grant to its environment');
  assert.equal(await access.canReveal(MEMBER, prodNotGranted), false);
});

test('A grant opens nothing to someone who is not a member', async () => {
  const exMember = { id: 12 }; // holds a grant row but is not on the project
  const local = makeAccess({
    roleOf: async () => null,
    serverProjectIds: async () => [],
    activeGrant: async () => ({ id: 1 }),
  });
  assert.equal(await local.canSee(exMember, prodGranted), false);
});

test('An expired or revoked grant opens nothing (activeGrant finds none)', async () => {
  const local = makeAccess({
    roleOf: async () => 'member',
    serverProjectIds: async () => [],
    activeGrant: async () => null,
  });
  assert.equal(await local.canSee(MEMBER, prodGranted), false);
  assert.equal(await local.canSee(MEMBER, stagingSecret), true);
});

test('Server secrets: administrators, and leads of projects with an active environment on that server', async () => {
  assert.equal(await access.canSee(LEAD, serverSecret), true, 'a lead of a project running there');
  assert.equal(await access.canSee(MEMBER, serverSecret), false, 'a member of that project is not enough');
  assert.equal(await access.canSee(OTHER_LEAD, serverSecret), false, 'a lead of a project not running there');
  assert.equal(await access.canSee(LEAD, idleServerSecret), false, 'a server nothing active runs on');
});

test('Company secrets: administrators only', async () => {
  for (const u of [LEAD, MEMBER, OTHER_LEAD, NOBODY]) assert.equal(await access.canSee(u, companySecret), false);
  assert.equal(access.isListed(LEAD, companySecret), false, 'not even listed');
  assert.equal(access.isListed(ADMIN, companySecret), true);
});

test('Someone on no project reaches nothing, but sees that a project secret exists', async () => {
  for (const s of [projectSecret, stagingSecret, prodNotGranted, serverSecret]) {
    assert.equal(await access.canSee(NOBODY, s), false);
    assert.equal(access.isListed(NOBODY, s), true);
  }
});

test('A wiped secret is never revealed, even to an administrator', async () => {
  assert.equal(await access.canSee(ADMIN, wiped), true);
  assert.equal(await access.canReveal(ADMIN, wiped), false);
  assert.equal(await access.canReveal(LEAD, wiped), false);
});

test('Who may add where (D2): admin anywhere; lead on the project and its environments; member not on production', async () => {
  const at = (scopeType, extra = {}) => ({ scopeType, projectId: 1, ...extra });
  assert.equal(await access.canAddAt(ADMIN, { scopeType: 'company' }), true);
  assert.equal(await access.canAddAt(ADMIN, { scopeType: 'server', serverId: 5 }), true);
  assert.equal(await access.canAddAt(LEAD, at('environment', { isProduction: true })), true);
  assert.equal(await access.canAddAt(MEMBER, at('project')), true);
  assert.equal(await access.canAddAt(MEMBER, at('environment', { isProduction: false })), true);
  assert.equal(await access.canAddAt(MEMBER, at('environment', { isProduction: true })), false);
  assert.equal(await access.canAddAt(LEAD, { scopeType: 'server', serverId: 5 }), false);
  assert.equal(await access.canAddAt(LEAD, { scopeType: 'company' }), false);
  assert.equal(await access.canAddAt(NOBODY, at('project')), false);
});

test('Grants are managed by an administrator or the project\'s lead', async () => {
  assert.equal(await access.canManageGrants(ADMIN, 1), true);
  assert.equal(await access.canManageGrants(LEAD, 1), true);
  assert.equal(await access.canManageGrants(MEMBER, 1), false);
  assert.equal(await access.canManageGrants(OTHER_LEAD, 1), false);
});

test('No user, no access', async () => {
  assert.equal(await access.canSee(null, projectSecret), false);
  assert.equal(await access.canSee({ id: 0 }, projectSecret), false);
  assert.equal(access.isListed(null, projectSecret), false);
});
