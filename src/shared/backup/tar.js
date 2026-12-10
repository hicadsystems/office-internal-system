'use strict';

/*
 * A small POSIX tar (ustar) writer and reader for the backup archive (WP2), so the archive is a plain .tar that any
 * tar program can open once it is decrypted and unzipped, with no extra npm package. Regular files only; names up to
 * 100 characters (the backup's names are short: database.sql, manifest.json, photos/<32 hex>.jpg, logos/<name>).
 *
 *   const out = tarWriter(stream)               stream: a Writable (the gzip stream)
 *   await out.addBuffer(name, buffer, mtime)
 *   await out.addFile(name, path)               streamed, so a large dump is never held in memory
 *   await out.finish()                          the two empty blocks that end an archive
 *
 *   readEntries(tarPath)  -> [{ name, size, offset }]   the files in a .tar on disk (offset: where the data starts)
 */
const fs = require('fs');

const BLOCK = 512;
const MAX_NAME = 100;

function octal(n, width) {
  return `${n.toString(8).padStart(width - 1, '0')}\0`;
}

function header(name, size, mtime) {
  if (!name || Buffer.byteLength(name) > MAX_NAME || name.includes('..') || name.startsWith('/')) {
    throw new Error(`A backup entry has a name the archive cannot hold: ${name}`);
  }
  const h = Buffer.alloc(BLOCK, 0);
  h.write(name, 0, MAX_NAME, 'utf8');
  h.write(octal(0o600, 8), 100, 'ascii');                 // mode
  h.write(octal(0, 8), 108, 'ascii');                     // uid
  h.write(octal(0, 8), 116, 'ascii');                     // gid
  h.write(octal(size, 12), 124, 'ascii');                 // size
  h.write(octal(Math.floor(mtime.getTime() / 1000), 12), 136, 'ascii');
  h.write('        ', 148, 'ascii');                       // checksum, as spaces while it is summed
  h.write('0', 156, 'ascii');                             // a regular file
  h.write('ustar\0', 257, 'ascii');
  h.write('00', 263, 'ascii');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return h;
}

const padding = (size) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK, 0);

function tarWriter(stream) {
  let failed = null;
  stream.on('error', (err) => { failed = err; });
  // waits for 'drain' when the stream is full; listeners are removed again, so a long archive adds none
  const write = (buf) => new Promise((resolve, reject) => {
    if (failed) { reject(failed); return; }
    if (stream.write(buf)) { resolve(); return; }
    const onDrain = () => { stream.off('error', onError); resolve(); };
    const onError = (err) => { stream.off('drain', onDrain); reject(err); };
    stream.once('drain', onDrain);
    stream.once('error', onError);
  });
  return {
    async addBuffer(name, buf, mtime = new Date()) {
      await write(header(name, buf.length, mtime));
      await write(buf);
      await write(padding(buf.length));
    },
    async addFile(name, filePath) {
      const st = await fs.promises.stat(filePath);
      await write(header(name, st.size, st.mtime));
      let written = 0;
      for await (const chunk of fs.createReadStream(filePath)) {
        written += chunk.length;
        await write(chunk);
      }
      if (written !== st.size) throw new Error(`${name} changed while it was being backed up.`);
      await write(padding(st.size));
    },
    async finish() {
      await write(Buffer.alloc(BLOCK * 2, 0));
    },
  };
}

function readEntries(tarPath) {
  const fd = fs.openSync(tarPath, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    const entries = [];
    const h = Buffer.alloc(BLOCK);
    let pos = 0;
    while (pos + BLOCK <= total) {
      fs.readSync(fd, h, 0, BLOCK, pos);
      if (h.every((b) => b === 0)) break;
      const field = (start, len) => h.subarray(start, start + len).toString('utf8').replace(/\0.*$/s, '').trim();
      let sum = 0;
      for (let i = 0; i < BLOCK; i += 1) sum += i >= 148 && i < 156 ? 32 : h[i];
      if (sum !== parseInt(field(148, 8), 8)) throw new Error('The archive is damaged (a header checksum does not match).');
      const prefix = field(345, 155);
      const name = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
      const size = parseInt(field(124, 12), 8) || 0;
      const type = field(156, 1) || '0';
      if (type === '0') entries.push({ name, size, offset: pos + BLOCK });
      pos += BLOCK + size + padding(size).length;
    }
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { tarWriter, readEntries };
