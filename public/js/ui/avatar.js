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
 * WP3 adds `project` beside `person` (a project's logo, else its current avatar), on the same circle.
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

export function initialsOf(name = '') {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  return words.length ? words[0].slice(0, 2).toUpperCase() : '?';
}

export function avatar({ person = null, name = '', initials, src, size = 'base', className = '' } = {}) {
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

/**
 * The older call (name, photo URL, size, initials, extra classes): kept so screens written before WP1 keep working;
 * new code calls avatar({ person }).
 */
export function photoAvatar(name, photoUrl, size = 'base', initials, className = '') {
  return avatar({ person: { fullName: name, photoUrl: photoUrl || null }, initials, size, className });
}
