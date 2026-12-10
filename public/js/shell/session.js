/*
 * session: who is signed in, and signing out. The shell fills it from
 * /api/auth/me before the first page draws.
 *
 *   getUser()   { username, fullName, role, roleId, fullAccess, email } or null
 *   roleLabel(user)   the role's name ('Administrator', 'Developer', ...)
 *   signOut()   ends the session on the server, signs out the other tabs and returns to the sign-in page
 *   accountItems()   the account menu, in three groups: Change Password, Lock Screen, My Photo (WP1, with the
 *                    person's avatar); Dark Mode / Light Mode; Sign Out (the User Guide joins with G1, Download App with X1)
 */
import { api } from '../core/api.js';
import { currentTheme, toggleTheme } from '../core/theme.js';
import { lockScreen, announceSignOut } from './lock.js';
import { openChangePassword } from './password.js';
import { openMyPhoto } from './photo.js';
import { avatar } from '../ui/avatar.js';

let user = null;

export const getUser = () => user;
export function setUser(u) { user = u; }

export function roleLabel(u) {
  return String((u && u.role) || 'User');
}

export async function signOut() {
  try {
    await api.post('/api/auth/logout', undefined, { skipAuthRedirect: true });
  } catch (_) {
    // the session ends on this side either way
  }
  announceSignOut();
  window.location.href = '/index.html';
}

export function accountItems() {
  return [
    { label: 'Change Password', icon: 'key-round', onSelect: () => openChangePassword() },
    { label: 'Lock Screen', icon: 'lock-keyhole', onSelect: () => lockScreen('manual') },
    { label: 'My Photo', lead: avatar({ person: user || {}, size: 'xs', className: 'shadow-none ring-0' }), onSelect: () => openMyPhoto() },
    { divider: true },
    currentTheme() === 'dark'
      ? { label: 'Light Mode', icon: 'sun', onSelect: toggleTheme }
      : { label: 'Dark Mode', icon: 'moon', onSelect: toggleTheme },
    { divider: true },
    { label: 'Sign Out', icon: 'log-out', onSelect: signOut },
  ].filter(Boolean);
}
