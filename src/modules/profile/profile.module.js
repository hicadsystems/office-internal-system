'use strict';

/*
 * Profile photos (WP1). Public: its routes guard themselves with requireAuth (as the auth module does), because
 * reading a photo needs no screen privilege: every signed-in person sees the people they work with. Owner's decision
 * (10/12/2026), stated as a Rule change in WP1's report.
 *
 *   GET    /api/profile/photo/:userId   the photo, to signed-in users only (404 when there is none)
 *   PUT    /api/profile/photo           set or replace your own photo (the picture's bytes as the body)
 *   DELETE /api/profile/photo           remove your own photo
 *
 * An administrator changes another person's photo through Manage Users (PUT and DELETE /api/users/:id/photo,
 * admin.users edit), with the same service.
 */
module.exports = {
  key: 'profile',
  label: 'Profile',
  basePath: '/api/profile',
  routes: './profile.routes',
  public: true,
  privileges: [],
};
