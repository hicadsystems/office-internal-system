'use strict';

const { AppError } = require('../shared/errors');

function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    const payload = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    if (err.fields) {
      payload.error.fields = err.fields;
    }
    return res.status(err.status).json(payload);
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
      },
    });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'TOO_LARGE',
        message: 'The request is too large.',
      },
    });
  }

  if (err && err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_RECORD',
        message: 'A record with those unique details already exists.',
      },
    });
  }

  if (err && (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_ROW_IS_REFERENCED_2')) {
    return res.status(422).json({
      error: {
        code: 'INVALID_REFERENCE',
        message: 'One or more selected reference values do not exist.',
      },
    });
  }

  // Never the whole error: a database error carries the statement with its values (a hash, a ciphertext)
  console.error('[OIS Unhandled Error]', (err && err.code) || '', (err && err.message) || String(err));
  if (err && err.stack && !err.sql) console.error(err.stack.split('\n').slice(1, 6).join('\n'));
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred. Please try again.',
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
