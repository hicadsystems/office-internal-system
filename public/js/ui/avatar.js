/*
 * avatar: a person drawn the one way (owner, 10/12/2026): their uploaded photo when they have one, their initials
 * when not, the same size and the same round shape either way. Every screen that shows a person uses it and never
 * draws initials or an <img> for a person by hand (docs/design/components.md, Avatar).
 *
 *   avatar({ person, size, className })
 *     person    { fullName, photoUrl } as the API returns a person (CONVENTIONS.md, API); photoUrl null: initials
 *     size      'xs' (32 px, search rows) | 'sm' (36 px, dashboard rows) | 'md' (40 px, list cards)
 *               | 'base' (44 px, default) | 'lg' (48 px, record card) | 'xl' (64 px, the record head) | '2xl' (80 px)
 *   avatar({ name, initials, src, size })   still accepted: a name for the initials, initials given directly, a photo URL
 *
 * The photo fills the circle (object-cover). If it cannot be loaded (removed, a missing file, the network) the
 * initials take its place: a listener, never an on*= attribute (the CSP forbids them). The photo is served only to
 * signed-in users by GET /api/profile/photo/:userId, the version in its URL, so a new photo shows at once.
 * A project (WP3, owner 10/12/2026: a project's logo is its avatar everywhere) is drawn by the same component:
 *   avatar({ project, size })
 *     project   { name, taskPrefix, logoUrl } as the API returns a project (projectDto); logoUrl null: the project's own
 *               avatar, its task prefix (up to three letters) or, without one, the initials of its name
 *   The logo sits whole (object-contain) on its own round surface, so a transparent logo keeps its transparency (owner
 *   decision 3); served only to signed-in users by GET /api/projects/:id/logo, the version in its URL. A logo that
 *   cannot be loaded falls back to the project's own avatar, as a photo does.
 *
 * Same on a phone, except 'xl' drops to 56 px.
 */
import { cx, h } from './html.js';

const SIZES = {
  xs: 'h-8 w-8 text-2xs',
  sm: 'h-9 w-9 text-xs',
  base: 'h-11 w-11 text-sm',
  md: 'h-10 w-10 text-xs',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-xl phone:h-14 phone:w-14 phone:text-lg',
  '2xl': 'h-20 w-20 text-2xl',
};

const CIRCLE = 'flex flex-none items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-brand-fill to-brand-deep font-semibold text-on-fill shadow-sm ring-2 ring-background';
// a project's logo: its own neutral round surface (never the brand gradient), so a transparent logo stays transparent
const LOGO_SURFACE = 'flex flex-none items-center justify-center overflow-hidden rounded-full bg-background shadow-sm ring-1 ring-border';

export function initialsOf(name = '') {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  return words.length ? words[0].slice(0, 2).toUpperCase() : '?';
}

/** A project's own avatar: its task prefix (up to three letters), or the initials of its name. */
export function projectInitials(project = {}) {
  const prefix = String(project.taskPrefix || '').trim();
  return prefix ? prefix.slice(0, 3).toUpperCase() : initialsOf(project.name || '');
}

export function avatar({ person = null, project = null, name = '', initials, src, size = 'base', className = '' } = {}) {
  if (project) return projectAvatar(project, { initials, size, className });
  const who = person ? person.fullName || person.username || '' : name;
  const photo = person ? person.photoUrl || null : src || null;
  const letters = initials || initialsOf(who);
  const node = h('span', {
    className: cx(CIRCLE, SIZES[size] || SIZES.base, className),
    dataset: { avatar: photo ? 'photo' : 'initials' },
  });
  const showInitials = () => {
    node.dataset.avatar = 'initials';
    node.setAttribute('aria-hidden', 'true');
    node.replaceChildren(document.createTextNode(letters));
  };
  if (!photo) {
    showInitials();
    return node;
  }
  const img = h('img', { src: photo, alt: '', className: 'h-full w-full object-cover', decoding: 'async', draggable: 'false' });
  img.addEventListener('error', showInitials, { once: true });
  node.setAttribute('aria-hidden', 'true');
  node.appendChild(img);
  return node;
}

function projectAvatar(project, { initials, size, className }) {
  const letters = initials || projectInitials(project);
  const logo = project.logoUrl || null;
  const sized = SIZES[size] || SIZES.base;
  const node = h('span', { className: cx(logo ? LOGO_SURFACE : CIRCLE, sized, className), dataset: { avatar: logo ? 'logo' : 'project' }, 'aria-hidden': 'true' });
  const showOwn = () => {
    node.dataset.avatar = 'project';
    node.className = cx(CIRCLE, sized, className);
    node.replaceChildren(document.createTextNode(letters));
  };
  if (!logo) {
    showOwn();
    return node;
  }
  const img = h('img', { src: logo, alt: '', className: 'h-full w-full object-contain', decoding: 'async', draggable: 'false' });
  img.addEventListener('error', showOwn, { once: true });
  node.appendChild(img);
  return node;
}

/**
 * The older call (name, photo URL, size, initials, extra classes): kept so screens written before WP1 keep working;
 * new code calls avatar({ person }).
 */
export function photoAvatar(name, photoUrl, size = 'base', initials, className = '') {
  return avatar({ person: { fullName: name, photoUrl: photoUrl || null }, initials, size, className });
}
