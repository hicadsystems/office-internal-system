'use strict';

/*
 * The vault's access rules: the ONE place that decides who reaches a secret (CONVENTIONS.md, The vault). Every vault
 * route, list, reveal, grant and the offboarding report asks here; nothing else reads membership or grants for a
 * secret. Membership itself is read only through projects.service.roleOf.
 *
 *   | Who            | Reaches                                                                   |
 *   | Administrator  | every secret, company secrets included                                    |
 *   | Project lead   | all of that project's secrets (its own and its environments'), production included |
 *   | Project member | that project's non-production secrets; production only through a grant   |
 *   | Server secrets | administrators, and the leads of projects with an active environment on that server |
 *   | Company        | administrators only                                                       |
 *
 * A production secret is one attached to an environment whose type has is_production = 1. A grant (secret_grants)
 * opens one production secret, or every secret of one production environment, to a MEMBER of its project, until its
 * last day (expires_on, inclusive, in the company's time zone) unless revoked. A grant never opens anything to someone
 * who is no longer a member: removing a member closes it.
 *
 *   canSee(user, secret)      may open the secret's record (its label, template, scope and rotation; never a value)
 *   canReveal(user, secret)   may reveal its value: canSee, and not wiped
 *   isListed(user, secret)    may know that it exists: a company secret is listed to administrators only; every other
 *                             secret is listed to everyone who opens the vault (D2: "Not allowed" shows it exists,
 *                             never its value)
 *   canAddAt(user, scope)     may add a secret here (D2): an administrator anywhere; a lead on the project and its
 *                             environments; a member on the project and its non-production environments. A server's
 *                             and the company's secrets are added by administrators
 *   canManageGrants(user, projectId)   an administrator or one of the project's leads
 *
 * `user` is { id, fullAccess } (contextOf(req): { userId, fullAccess } works too). `secret` is the access shape the
 * repo returns (accessShape): { id, scopeType, projectId, environmentId, serverId, isProduction, wiped }, where
 * projectId is the project of a project or environment secret.
 *
 * The lookups are injected (makeAccess(deps)) so tests/unit/vault-access.test.js proves every row of the table without
 * a database; the module's default export uses the real ones.
 */

function userIdOf(user) {
  if (!user) return null;
  const id = user.id !== undefined ? user.id : user.userId;
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}
const isAdmin = (user) => !!(user && user.fullAccess);

function makeAccess(deps) {
  const { roleOf, serverProjectIds, activeGrant } = deps;

  async function canSee(user, s) {
    const uid = userIdOf(user);
    if (!uid || !s) return false;
    if (isAdmin(user)) return true;
    if (s.scopeType === 'company') return false;
    if (s.scopeType === 'server') {
      for (const pid of await serverProjectIds(s.serverId)) {
        if ((await roleOf(uid, pid)) === 'lead') return true;
      }
      return false;
    }
    if (s.scopeType !== 'project' && s.scopeType !== 'environment') return false;
    const role = await roleOf(uid, s.projectId);
    if (role === 'lead') return true;
    if (role !== 'member') return false;
    if (!(s.scopeType === 'environment' && s.isProduction)) return true;
    return !!(await activeGrant(uid, s));
  }

  async function canReveal(user, s) {
    if (!s || s.wiped) return false;
    return canSee(user, s);
  }

  function isListed(user, s) {
    if (!s || !userIdOf(user)) return false;
    return s.scopeType !== 'company' || isAdmin(user);
  }

  /** scope: { scopeType, projectId, serverId, isProduction } (an environment's projectId and isProduction). */
  async function canAddAt(user, scope) {
    const uid = userIdOf(user);
    if (!uid || !scope) return false;
    if (isAdmin(user)) return true;
    if (scope.scopeType === 'company' || scope.scopeType === 'server') return false;
    const role = await roleOf(uid, scope.projectId);
    if (role === 'lead') return true;
    if (role !== 'member') return false;
    return !(scope.scopeType === 'environment' && scope.isProduction);
  }

  async function canManageGrants(user, projectId) {
    const uid = userIdOf(user);
    if (!uid) return false;
    if (isAdmin(user)) return true;
    return (await roleOf(uid, projectId)) === 'lead';
  }

  return { canSee, canReveal, isListed, canAddAt, canManageGrants };
}

// ---- the real lookups (required lazily, so the unit tests load this file without a database)
let real = null;
function defaults() {
  if (!real) {
    /* eslint-disable global-require */
    const projects = require('../projects/projects.service');
    const repo = require('./vault.repo');
    const printouts = require('../../shared/printouts');
    /* eslint-enable global-require */
    real = makeAccess({
      roleOf: (userId, projectId) => projects.roleOf(userId, projectId),
      serverProjectIds: (serverId) => repo.serverProjectIds(serverId),
      activeGrant: async (userId, s) => repo.activeGrant(userId, s, await printouts.todayIso()),
    });
  }
  return real;
}

module.exports = {
  makeAccess,
  canSee: (user, s) => defaults().canSee(user, s),
  canReveal: (user, s) => defaults().canReveal(user, s),
  isListed: (user, s) => defaults().isListed(user, s),
  canAddAt: (user, scope) => defaults().canAddAt(user, scope),
  canManageGrants: (user, projectId) => defaults().canManageGrants(user, projectId),
};
