'use strict';

/*
 * A person in any response (CONVENTIONS.md, API): { id, fullName, photoUrl }. Every package puts a person
 * (an assignee, a lead, a member, the person on a time entry or an audit row) in its answers through this one
 * helper, and every screen hands it to the shared avatar component (public/js/ui/avatar.js), so the photo shows
 * wherever the person does.
 *
 *   personDto(row)                  from a users row: id, full_name (or fullName), username, photo_file, photo_updated_at
 *   personDto(row, { prefix: 'lead_' })   from columns aliased lead_id, lead_full_name, lead_photo_file, ...
 *   photoUrl(id, photoFile, photoUpdatedAt)   '/api/profile/photo/7?v=1733830000123', or null without a photo
 *
 * The URL carries the photo's version, so a new photo shows at once. It never carries the file's name: the photo
 * is served only to signed-in users by GET /api/profile/photo/:userId (src/modules/profile).
 * A repo that selects a person for a response selects PERSON_COLUMNS (or the same columns under a prefix).
 */

const PERSON_COLUMNS = 'u.id, u.username, u.full_name, u.photo_file, u.photo_updated_at';

// the photo's version: photo_updated_at in milliseconds, so a photo replaced within the same second still shows
function versionOf(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  const t = d.getTime();
  return Number.isNaN(t) ? null : t;
}

function photoUrl(id, photoFile, photoUpdatedAt) {
  if (!id || !photoFile) return null;
  const v = versionOf(photoUpdatedAt);
  return `/api/profile/photo/${Number(id)}${v ? `?v=${v}` : ''}`;
}

function personDto(row, { prefix = '' } = {}) {
  if (!row) return null;
  const get = (name) => row[`${prefix}${name}`];
  const id = get('id');
  if (id === null || id === undefined) return null;
  const fullName = get('full_name') || get('fullName') || get('username') || '';
  return {
    id: Number(id),
    fullName,
    photoUrl: photoUrl(id, get('photo_file'), get('photo_updated_at')),
  };
}

module.exports = { personDto, photoUrl, PERSON_COLUMNS };
