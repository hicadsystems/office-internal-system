/*
 * Dashboard (#dashboard). An empty page in S0: WP12 adds its tiles (projects, renewals, deployments,
 * tasks, sprints, hours, billing and the vault's health), read from GET /api/dashboard/summary.
 */
import { api } from '../core/api.js';
import { getUser } from '../shell/session.js';
import { pageHeader } from '../ui/page-header.js';
import { card } from '../ui/card.js';
import { emptyState } from '../ui/empty-state.js';

export async function mountDashboard(outlet, { info } = {}) {
  const user = getUser() || {};
  // the call checks the session and the grant; the tiles come with WP12
  await api.get('/api/dashboard/summary');
  outlet.replaceChildren(
    pageHeader({ title: info ? info.title : 'Dashboard', subtitle: info ? info.subtitle : '' }),
    card({
      padded: false,
      body: emptyState({
        icon: 'layout-dashboard',
        title: `Welcome, ${user.fullName || user.username || ''}`.trim(),
        text: 'The dashboard’s tiles arrive as the modules are built.',
      }),
    })
  );
}
