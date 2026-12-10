'use strict';

/*
 * The body of a photo upload: the picture's raw bytes (application/octet-stream), at most 2 MB, as req.body (a
 * Buffer). A body over 2 MB is refused with 413 PHOTO_TOO_LARGE before it is read further. Used by the profile
 * module's own route and by Manage Users' (PUT /api/users/:id/photo).
 */
const express = require('express');
const { MAX_BYTES } = require('../../shared/image');
const { AppError } = require('../../shared/errors');

const raw = express.raw({ type: () => true, limit: MAX_BYTES });

function photoBody(req, res, next) {
  raw(req, res, (err) => {
    if (err && err.type === 'entity.too.large') {
      return next(new AppError(413, 'PHOTO_TOO_LARGE', 'The photo is larger than 2 MB. Choose a smaller one.'));
    }
    return next(err);
  });
}

module.exports = { photoBody };
