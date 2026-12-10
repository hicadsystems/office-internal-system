'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const config = require('./config');
const db = require('./db');
const { mountModules } = require('./modules');
const { forbidden } = require('./shared/errors');
const { notFoundHandler, errorHandler } = require('./middleware/error');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

// A strict Content-Security-Policy: no inline scripts, nothing from another origin, never framed.
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    frameguard: { action: 'deny' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // the component kit sets a few style attributes (widths, positions); styles cannot run code
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        manifestSrc: ["'self'"],
        objectSrc: ["'self'", 'blob:'],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// CSRF: the session cookie is SameSite=Strict, and every request that changes something must also carry
// X-Requested-With: ois (js/core/api.js adds it). A cross-site form cannot set that header.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
app.use('/api', (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.get('X-Requested-With') !== 'ois') {
    return next(forbidden('This request was refused: it did not come from the app.', 'CSRF'));
  }
  return next();
});

// Liveness and database readiness
app.get('/api/health', async (_req, res) => {
  try {
    await db.ping();
    res.json({ data: { status: 'ok', database: 'connected' } });
  } catch (_) {
    res.status(503).json({
      error: { code: 'DB_UNAVAILABLE', message: 'Database connection is unavailable.' },
    });
  }
});

// Every module's router, from its manifest (src/modules/<module>/<module>.module.js)
mountModules(app);

// Unknown /api routes answer JSON 404
app.use('/api', notFoundHandler);

// PDF.js (the pdfjs-dist package), served from our own origin at /vendor/pdfjs for the app's PDF preview
// (public/js/ui/pdf-preview.js, P1): the library and its worker, and the fonts a PDF may name without embedding.
// As CIRERMS: straight from the installed package, so the version is the one package-lock.json pins.
try {
  const pdfjsDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const vendor = { maxAge: config.isProduction ? '1d' : 0, index: false };
  app.use('/vendor/pdfjs/build', express.static(path.join(pdfjsDir, 'build'), vendor));
  app.use('/vendor/pdfjs/standard_fonts', express.static(path.join(pdfjsDir, 'standard_fonts'), vendor));
} catch (_) {
  console.warn('[OIS] pdfjs-dist is not installed: run npm ci; the PDF preview on phones needs it.');
}

// The sign-in page and the shell, from public/
app.use(
  express.static(config.publicDir, {
    index: 'index.html',
    etag: true,
    maxAge: config.isProduction ? '1h' : 0,
  })
);

app.get('/login', (_req, res) => {
  res.sendFile(path.join(config.publicDir, 'index.html'));
});

app.get('/app', (_req, res) => {
  res.sendFile(path.join(config.publicDir, 'app.html'));
});

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
