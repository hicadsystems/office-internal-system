'use strict';

/*
 * Pictures people upload: profile photos (WP1) and project logos (WP3). The one place an uploaded image is checked
 * and decoded. Pure JavaScript (`jimp`, and its WebAssembly WebP codec): no native module.
 *
 *   const { buffer, mime, ext } = await processSquare(upload)                 // a profile photo: 256 px JPEG
 *   await processSquare(upload, { format: 'png', flatten: false, codePrefix: 'LOGO' })   // a logo keeps its transparency
 *
 * What it does, in order, before anything is decoded:
 *   1. the size: at most MAX_BYTES (2 MB)                                   → 413 <PREFIX>_TOO_LARGE
 *   2. the type, read from the file's own first bytes (never its name or stated type): JPEG, PNG or WebP only;
 *      SVG, GIF and everything else are refused                              → 422 <PREFIX>_TYPE
 *   3. the pixel size, read from the header: at most MAX_SIDE a side and MAX_PIXELS in all, so a small file that
 *      claims a huge picture is refused before it can fill the memory        → 422 <PREFIX>_UNREADABLE
 * Then it decodes (an image that will not decode → 422 <PREFIX>_UNREADABLE), turns it upright by its EXIF
 * orientation, crops the centre square, resizes it to `size` and writes a NEW image: no EXIF, no ICC profile, no
 * other metadata, and the original bytes are never kept. A photo's transparency is flattened onto a neutral grey;
 * a logo (flatten: false, PNG) keeps it.
 */
const { AppError } = require('./errors');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 10000;
const MAX_PIXELS = 25 * 1000 * 1000;
const DEFAULT_SIZE = 256;
const JPEG_QUALITY = 85;
// what a transparent pixel of a photo becomes (a JPEG has no transparency): a neutral mid grey
const FLATTEN_GREY = 0x8a8a8aff;

const OUTPUT = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
};

// ---- the type, from the bytes ----

function sniff(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// ---- the pixel size, from the header (null when the header cannot be read) ----

function pngSize(buf) {
  if (buf.length < 24 || buf.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegSize(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) return null;
    // the start-of-frame markers (C0 to CF, except C4 DHT, C8 JPG and CC DAC) carry the size
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

function webpSize(buf) {
  if (buf.length < 30) return null;
  const chunk = buf.toString('latin1', 12, 16);
  if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  if (chunk === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) };
  }
  if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  return null;
}

const SIZE_OF = { jpeg: jpegSize, png: pngSize, webp: webpSize };

// ---- the decoder, made once (the WebP codec is an ES module, so it is imported on first use) ----

let jimpPromise = null;
function loadJimp() {
  if (!jimpPromise) {
    jimpPromise = (async () => {
      const { createJimp } = await import('@jimp/core');
      const { defaultFormats, defaultPlugins } = await import('jimp');
      const webp = (await import('@jimp/wasm-webp')).default;
      return createJimp({ formats: [...defaultFormats, webp], plugins: defaultPlugins });
    })();
    jimpPromise.catch(() => { jimpPromise = null; });
  }
  return jimpPromise;
}

/**
 * Checks, crops, resizes and re-encodes an uploaded picture. Resolves { buffer, mime, ext, size }; throws an
 * AppError (413 or 422, codes <codePrefix>_TOO_LARGE, _TYPE, _UNREADABLE) that says what was wrong.
 */
async function processSquare(input, { size = DEFAULT_SIZE, format = 'jpeg', flatten = format === 'jpeg', codePrefix = 'PHOTO', noun = 'photo' } = {}) {
  const out = OUTPUT[format];
  if (!out) throw new Error(`processSquare: format must be one of ${Object.keys(OUTPUT).join(', ')}.`);
  const buf = Buffer.isBuffer(input) ? input : Buffer.alloc(0);
  const fail = (status, code, message) => new AppError(status, `${codePrefix}_${code}`, message);

  if (!buf.length) throw fail(422, 'UNREADABLE', `Choose a ${noun} to upload.`);
  if (buf.length > MAX_BYTES) throw fail(413, 'TOO_LARGE', `The ${noun} is larger than 2 MB. Choose a smaller one.`);
  const type = sniff(buf);
  if (!type) throw fail(422, 'TYPE', `The ${noun} must be a JPEG, PNG or WebP picture.`);
  const dims = SIZE_OF[type](buf);
  if (!dims || !dims.width || !dims.height) throw fail(422, 'UNREADABLE', `The ${noun} could not be read. Choose another picture.`);
  if (dims.width > MAX_SIDE || dims.height > MAX_SIDE || dims.width * dims.height > MAX_PIXELS) {
    throw fail(422, 'UNREADABLE', `The ${noun} has too many pixels. Choose one at most ${MAX_SIDE} pixels a side.`);
  }

  const Jimp = await loadJimp();
  let image;
  try {
    image = await Jimp.fromBuffer(buf);
  } catch (_) {
    throw fail(422, 'UNREADABLE', `The ${noun} could not be read. Choose another picture.`);
  }
  const side = Math.min(image.width, image.height);
  if (!side) throw fail(422, 'UNREADABLE', `The ${noun} could not be read. Choose another picture.`);
  image.crop({ x: Math.floor((image.width - side) / 2), y: Math.floor((image.height - side) / 2), w: side, h: side });
  image.resize({ w: size, h: size });

  if (flatten) {
    const back = new Jimp({ width: size, height: size, color: FLATTEN_GREY });
    back.composite(image, 0, 0);
    image = back;
  }
  const buffer = format === 'jpeg'
    ? await image.getBuffer(out.mime, { quality: JPEG_QUALITY, exif: false, icc: false })
    : await image.getBuffer(out.mime);
  return { buffer, mime: out.mime, ext: out.ext, size };
}

module.exports = { processSquare, sniff, MAX_BYTES, MAX_SIDE, MAX_PIXELS, DEFAULT_SIZE };
