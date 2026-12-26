'use strict';

/*
 * npm run docs:book (K1, from CIRERMS): the Technical Handbook, one PDF and one Word file, built from the project's
 * Markdown.
 *
 *   docs/handbook/OIS-Technical-Handbook.pdf    (by renderPdf from src/templates/printouts/docs-book.hbs)
 *   docs/handbook/OIS-Technical-Handbook.docx   (by the `docx` package)
 *   docs/handbook/README.md                     (what they are and how to rebuild them)
 *
 *   npm run docs:book -- --check    reads the Markdown and lists its faults (exit 1 if any); writes nothing
 *
 * It needs no database and no web server: the footer's time is this machine's, because the company's time zone is a
 * setting in the database. The browser for the PDF is PDF_CHROMIUM_PATH in .env, or the one that
 * ships with @sparticuz/chromium. What it read is listed when it finishes, with any fault the book showed up in
 * the Markdown (a link to a missing file, for example); the Markdown itself is never changed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { execFileSync } = require('child_process');
const { buildModel, ROOT } = require('./model');
const { bookData } = require('./html');
const { buildWord } = require('./word');

const OUT_DIR = path.join(ROOT, 'docs', 'handbook');
const PDF = path.join(OUT_DIR, 'OIS-Technical-Handbook.pdf');
const DOCX = path.join(OUT_DIR, 'OIS-Technical-Handbook.docx');

/** The short id of the master commit the book is built from (the branch's fork point when built elsewhere). */
function masterCommit() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  for (const ref of ['origin/master', 'master']) {
    try { return git('rev-parse', '--short', git('merge-base', 'HEAD', ref)); } catch (e) { /* try the next */ }
  }
  try { return git('rev-parse', '--short', 'HEAD'); } catch (e) { return 'unknown'; }
}

/** The page (1 is the cover) each heading landed on, read from the links of the contents. */
async function headingPages(pdfBuffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(pdfBuffer), isEvalSupported: false, useSystemFonts: false }).promise;
  const pages = new Map();
  try {
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const links = (await page.getAnnotations()).filter((a) => a.subtype === 'Link' && typeof a.dest === 'string');
      for (const link of links) {
        if (pages.has(link.dest)) continue;
        const dest = await pdf.getDestination(link.dest);
        if (dest) pages.set(link.dest, (await pdf.getPageIndex(dest[0])) + 1);
      }
    }
    return { pages, total: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}

/**
 * The page each heading of the Word file lands on, for its contents, or null without LibreOffice (`soffice` on the PATH,
 * or SOFFICE_PATH). Word still works the numbers out again when it updates the field.
 */
async function layOut(word, ids) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ois-docs-book-'));
  try {
    fs.writeFileSync(path.join(dir, 'book.docx'), word);
    const args = [`-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile'))}`, '--headless', '--convert-to', 'pdf', '--outdir', dir, path.join(dir, 'book.docx')];
    execFileSync(process.env.SOFFICE_PATH || 'soffice', args, { stdio: 'ignore', timeout: 120000 });
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dir, 'book.pdf'))), isEvalSupported: false }).promise;
    // the contents' lines are the file's first links, in order: line n goes to heading n
    const found = [];
    for (let n = 1; n <= pdf.numPages && found.length < ids.length; n += 1) {
      const links = (await (await pdf.getPage(n)).getAnnotations()).filter((a) => a.subtype === 'Link' && Array.isArray(a.dest));
      links.sort((a, b) => b.rect[1] - a.rect[1]);
      for (const link of links) found.push((await pdf.getPageIndex(link.dest[0])) + 1);
    }
    await pdf.destroy();
    return found.length < ids.length ? null : new Map(ids.map((id, i) => [id, found[i]]));
  } catch (e) {
    return null;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const readmeText = (model) => `# Technical Handbook

The project's technical documents, combined into one book in two forms:

| File | What it is |
|---|---|
| \`OIS-Technical-Handbook.pdf\` | The book in the printouts' style: cover, contents with page numbers, each part and each document from a new page |
| \`OIS-Technical-Handbook.docx\` | The same book as a Word file, with Word's own heading styles, so it can be edited. Word asks to update the fields when it opens the file: choose **Yes**, and the contents fill in with their page numbers |

Both are built from the Markdown by a script. Do not edit them by hand: change the Markdown, then rebuild.

## What is in it

${[`- Introduction: \`${model.intro.path}\``, ...model.parts.map((p) => `- Part ${p.n}, ${p.title}: \`${p.dir}/\` (${p.files.length} files)`)].join('\n')}

Within a part the README comes first, then the other files in the order the README mentions them. A file added to one of these folders later is picked up by the same rules.

## Rebuild

\`\`\`bash
npm run docs:book
\`\`\`

\`npm run docs:book -- --check\` only checks the links.
It needs no database and no running server. The PDF is drawn by Chromium: set \`PDF_CHROMIUM_PATH\` in \`.env\`, or the browser that ships with \`@sparticuz/chromium\` is used. The script is \`scripts/docs-book/build.js\`, the PDF template is \`src/templates/printouts/docs-book.hbs\` with \`docs-book.css\`, and the Word file is drawn by the \`docx\` package. When it finishes, the script lists the files it read and any fault the book showed up in the Markdown.
`;

/** 'yyyy-mm-ddThh:mm' on this machine. renderPdf prints a time in this form as it is, without asking the database. */
function localTime() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

async function main() {
  if (process.argv.includes('--check')) {
    const { faults, read } = buildModel();
    console.log(faults.length ? `docs:book: ${faults.length} fault(s) in ${read.length} files:\n${faults.map((f) => `  - ${f}`).join('\n')}` : `docs:book: ${read.length} files read, every link works`);
    process.exit(faults.length ? 1 : 0);
  }
  const { renderPdf, close } = require('../../src/shared/printouts');
  const model = buildModel();
  const now = localTime();
  const info = { date: `${now.slice(8, 10)}/${now.slice(5, 7)}/${now.slice(0, 4)}`, commit: masterCommit() };
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const data = bookData(model, info);
  data.title = 'Technical Handbook';
  data.generatedAt = now;
  const options = { maxHtmlMb: 60 };
  try {
    const first = await renderPdf('docs-book', data, options);
    const { pages } = await headingPages(first);
    data.toc.forEach((e) => { e.page = pages.get(e.id) || ''; });
    const final = await renderPdf('docs-book', data, options);
    const check = await headingPages(final);
    const moved = data.toc.filter((e) => check.pages.get(e.id) !== e.page);
    if (moved.length) throw new Error(`The contents' page numbers moved on the second pass (${moved.length} headings); build again.`);
    fs.writeFileSync(PDF, final);
    console.log(`PDF   ${path.relative(ROOT, PDF)}  ${check.total} pages  ${(final.length / 1024).toFixed(0)} KB`);
  } finally {
    await close();
  }

  const mark = path.join(ROOT, 'public', 'assets', 'icons', 'icon-512.png');
  const wordPages = await layOut(await buildWord(model, info, mark), data.toc.map((e) => e.id));
  const word = await buildWord(model, info, mark, wordPages || undefined);
  fs.writeFileSync(DOCX, word);
  console.log(`Word  ${path.relative(ROOT, DOCX)}  ${(word.length / 1024).toFixed(0)} KB${wordPages ? '' : "  (no LibreOffice here: its contents get their page numbers when Word updates them)"}`);

  fs.writeFileSync(path.join(OUT_DIR, 'README.md'), readmeText(model));

  console.log(`\nFiles read (${model.read.length}):`);
  model.read.forEach((f) => console.log(`  ${f}`));
  console.log(model.faults.length ? `\nFaults the book showed up (the Markdown is unchanged):\n${model.faults.map((f) => `  - ${f}`).join('\n')}` : '\nNo faults found in the Markdown.');
}

main().catch((e) => { console.error(e); process.exit(1); });
