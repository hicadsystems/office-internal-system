#!/usr/bin/env node
'use strict';

/*
 * Takes the User Guide's pictures (docs/manual/README.md says how a picture is specified).
 *
 *   npm run guide:shots                          every picture of every chapter
 *   npm run guide:shots -- --chapter <slug>      one chapter's
 *   npm run guide:shots -- --shot <id>           one picture
 *   npm run guide:shots -- --stale               only the pictures whose spec or screen changed, or that are missing
 *   --jobs <n>      pictures taken at the same time (default 4)       --url <address>   the running app (default http://localhost:3000)
 *
 * Needs the app running on a fresh database with the demo seed (npm run migrate:fresh, npm run seed, npm start) and the
 * machine's Playwright (NODE_PATH=$(npm root -g) when it is installed globally); it installs nothing.
 *
 * Four captures of every picture, `<id>.<device>.<theme>.png` in docs/manual/img/<chapter>/: desktop 1440 x 900 and phone
 * 390 x 844, each in light and in dark, at device scale 2. Built to be fast:
 *   - one browser for the whole run;
 *   - each demo account signs in once, through the API (its password, then a 2FA code), and every picture of that account reuses the session;
 *   - the desktop and the phone run of a picture go side by side, and `--jobs` pictures at a time;
 *   - the steps of a picture run once for each device: the light capture is taken, the theme is switched in place (as the
 *     app's own switch does, with no reload and no transitions), the next frame is awaited, and the dark capture is
 *     taken with the same crop and the same marks;
 *   - nothing waits a fixed time: each step waits for what the next one needs (the fonts, the requests, the spinners).
 * Exit 0 when every picture asked for was taken, 1 when one was not (each says why).
 */
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const ANSWERS = require('./answers');
// the demo accounts' 2FA codes, made as the walkthroughs make them (a code works once: both keep the same list)
const { totpCode, TOTP_SECRETS } = require('../../tests/e2e/helpers');

/* The demo accounts a picture can be taken as: its `as:`. They are README.md's (section 8), development only. */
const ACCOUNTS = {
  admin: ['admin', 'Admin123'],   // Administrator: every privilege
  lead1: ['lead1', 'Lead1234'],   // Developer: leads Fleet Tracker and Greenfield Results
  dev1: ['dev1', 'Dev12345'],     // Developer: a member of Fleet Tracker
  dev2: ['dev2', 'Dev23456'],     // Developer: leads the other demo projects
};

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
/* The moment every picture shows: 10:00 in the browser, on the server's own day (the demo data is dated from the day it is seeded). */
const PICTURE_TIME = new Date(`${new Date().toISOString().slice(0, 10)}T10:00:00+01:00`);
const WAIT_MS = 8000;
/* A screen that makes a PDF takes longer (the guide's book is made twice); a wait step and a settle allow for it. */
const SETTLE_MS = 45000;

/* What never reaches a picture: motion, the caret, toasts, tooltips and the focus a step left behind. */
const QUIET = `
*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; scroll-behavior: auto !important; }
#toast-root, [role="tooltip"] { display: none !important; }
*:focus, *:focus-visible { outline: none !important; box-shadow: none !important; }
`;

function options(argv) {
  const out = { chapter: null, shot: null, stale: false, jobs: 4, url: 'http://localhost:3000' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--chapter') out.chapter = argv[(i += 1)];
    else if (a === '--shot') out.shot = argv[(i += 1)];
    else if (a === '--stale') out.stale = true;
    else if (a === '--jobs') out.jobs = Math.max(1, Number(argv[(i += 1)]) || 4);
    else if (a === '--url') out.url = String(argv[(i += 1)]).replace(/\/$/, '');
    else if (a === '--help') out.help = true;
    else throw new Error(`Unknown option ${a} (try --help)`);
  }
  return out;
}

/** The pictures asked for: { chapter, spec }. */
function wanted(opts) {
  const { chapters, problems } = lib.store.get();
  if (problems.length) throw new Error(`The chapters have problems (npm run guide:check):\n  ${problems.slice(0, 8).join('\n  ')}`);
  const out = [];
  chapters.forEach((chapter) => {
    if (opts.chapter && chapter.slug !== opts.chapter) return;
    Object.values(chapter.shots).forEach((spec) => {
      if (opts.shot && spec.id !== opts.shot) return;
      if (opts.stale && !lib.isStale(chapter.slug, spec)) return;
      if (spec.as !== 'guest' && !ACCOUNTS[spec.as]) throw new Error(`${chapter.file}: picture ${spec.id}: as ${spec.as} is not a demo account (${Object.keys(ACCOUNTS).join(', ')}, guest)`);
      if (spec.answers && !ANSWERS[spec.answers]) throw new Error(`${chapter.file}: picture ${spec.id}: no answers named ${spec.answers} in scripts/guide/answers.js`);
      out.push({ chapter: chapter.slug, spec });
    });
  });
  if (opts.shot && !out.length && !opts.stale) throw new Error(`No picture named ${opts.shot}`);
  return out;
}

/* ---------- signing in: the password, then the 2FA code, once per account, through the API ---------- */

const cookieOf = (res, name) => {
  const m = res.headers.getSetCookie().map((c) => new RegExp(`^${name}=([^;]+)`).exec(c)).find(Boolean);
  return m ? m[1] : null;
};

async function login(origin, account) {
  const [username, password] = ACCOUNTS[account];
  const post = (url, body, cookie) => fetch(`${origin}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ois', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  const first = await post('/api/auth/login', { username, password });
  if (!first.ok) throw new Error(`${account} could not sign in (${first.status}): is the app running on a fresh demo database?`);
  const ticket = cookieOf(first, 'ois_signin');
  if (!ticket) throw new Error(`${account}: the password was taken but no 2FA step followed: make a vault key (npm run vault:keygen) before npm run migrate:fresh`);
  const res = await post('/api/auth/login/verify', { code: await totpCode(TOTP_SECRETS[username]) }, `ois_signin=${ticket}`);
  const session = res.ok && cookieOf(res, 'ois_session');
  if (!session) throw new Error(`${account}: the 2FA code was refused (${res.status})`);
  return decodeURIComponent(session);
}

// one sign-in at a time: a code works once, so two at the same moment would wait for the same one
let queue = Promise.resolve();
const loginInTurn = (origin, account) => {
  const next = queue.then(() => login(origin, account));
  queue = next.catch(() => null);
  return next;
};

const sessions = new Map();
/** The account's session, signed in the first time it is asked for and shared by every picture after. */
function signIn(origin, account) {
  if (!sessions.has(account)) sessions.set(account, loginInTurn(origin, account));
  return sessions.get(account);
}

/** Puts a spec's invented answers (scripts/guide/answers.js) in place of the server's. */
async function useAnswers(page, name) {
  const answers = await ANSWERS[name]();
  await page.route('**/api/auth/**', (route) => {
    const req = route.request();
    const data = answers[`${req.method()} ${new URL(req.url()).pathname}`];
    if (!data) return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
}

/** Hides what a `mask` names: its words become dots, a picture is blurred. Nothing of the value is left on the page. */
async function maskAll(page, targets) {
  for (const t of targets) {
    const el = await find(page, t);
    await el.evaluate((n) => {
      if (/^(IMG|SVG|CANVAS)$/i.test(n.tagName)) { n.style.filter = 'blur(14px)'; return; }
      if ('value' in n && /^(INPUT|TEXTAREA)$/.test(n.tagName)) { n.value = '\u2022'.repeat(10); return; }
      n.textContent = '\u2022'.repeat(10);
    });
  }
}

/* ---------- finding what a step names ---------- */

/** A target as a Playwright locator inside `scope`. */
function locatorOf(scope, t) {
  const exact = { exact: true };
  switch (t.kind) {
    case 'button': return scope.getByRole('button', { name: t.name, ...exact });
    case 'link': return scope.getByRole('link', { name: t.name, ...exact });
    case 'tab': return scope.getByRole('tab', { name: t.name, ...exact });
    case 'menuitem': return scope.getByRole('menuitem', { name: t.name, ...exact });
    case 'heading': return scope.getByRole('heading', { name: t.name, ...exact });
    case 'label': return scope.getByLabel(t.name, exact);
    case 'text': return scope.getByText(t.name, exact);
    case 'searchbox': return scope.locator('input[type=search], [role=searchbox]');
    case 'role': return scope.getByRole(t.role, { name: t.name, ...exact });
    case 'css': return scope.locator(t.selector);
    case 'row': return scope.locator('#app-main tbody tr, #app-main [data-row]').filter({ visible: true }).nth(t.index - 1);
    default: throw new Error(`unknown target ${t.kind}`);
  }
}

const describeTarget = (t) => `${t.kind}${t.name ? ` "${t.name}"` : t.selector ? ` ${t.selector}` : t.index ? ` ${t.index}` : ''}`;

/** The first visible element a target names: in the open dialog when there is one, else anywhere on the page. */
async function find(page, t, patience = WAIT_MS) {
  const until = Date.now() + patience;
  for (;;) {
    const dialog = page.locator('[role=dialog]:visible').last();
    const scopes = (await dialog.count()) ? [dialog, page] : [page];
    for (const scope of scopes) {
      const all = await locatorOf(scope, t).all();
      for (const l of all) if (await l.isVisible().catch(() => false)) return l;
    }
    if (Date.now() > until) throw new Error(`${describeTarget(t)} is not on screen`);
    await page.waitForTimeout(60);
  }
}

/* ---------- waiting for the page to settle, with no fixed sleeps ---------- */

function watchRequests(page) {
  const state = { pending: 0 };
  page.on('request', (r) => { if (!r.url().startsWith('data:')) state.pending += 1; });
  page.on('requestfinished', () => { state.pending = Math.max(0, state.pending - 1); });
  page.on('requestfailed', () => { state.pending = Math.max(0, state.pending - 1); });
  return state;
}

/** Fonts ready, nothing loading, no spinner, every picture drawn, and a quiet frame. */
async function settle(page, requests) {
  const until = Date.now() + SETTLE_MS;
  for (;;) {
    const calm = await page.evaluate(async () => {
      await document.fonts.ready;
      const spinning = [...document.querySelectorAll('.animate-spin')].some((n) => n.getClientRects().length);
      // a picture still being fetched, where it is in view (one far down a page is only loaded when scrolled to)
      const drawing = [...document.images].some((i) => {
        const r = i.getBoundingClientRect();
        return r.width && r.top < window.innerHeight && r.bottom > 0 && !i.complete;
      });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return !spinning && !drawing;
    });
    if (calm && requests.pending === 0) return;
    if (Date.now() > until) throw new Error('the screen did not settle (still loading)');
    await page.waitForTimeout(40);
  }
}

/* ---------- the steps ---------- */

async function doStep(page, step) {
  if (step.action === 'press') { await page.keyboard.press(step.key); return; }
  const target = await find(page, step.target, step.action === 'wait' ? SETTLE_MS : WAIT_MS);
  if (step.action === 'click') await target.click();
  else if (step.action === 'fill') await target.fill(step.value);
  else if (step.action === 'wait') await target.waitFor({ state: 'visible' });
  else if (step.action === 'scroll') await target.scrollIntoViewIfNeeded();
  else if (step.action === 'select') await choose(page, target, step.value);
  else throw new Error(`unknown step ${step.action}`);
}

/** A dropdown: opened and its option pressed, as a person does (a native select by its value). */
async function choose(page, target, value) {
  const handle = await target.elementHandle();
  const kind = await handle.evaluate((el) => {
    if (el.tagName === 'SELECT') return el._customDropdown ? 'custom' : 'native';
    return el.closest('.custom-dropdown-wrapper') ? 'custom' : 'native';
  });
  if (kind === 'native') { await target.selectOption({ label: value }); return; }
  const box = await handle.evaluateHandle((el) => (el.tagName === 'SELECT' ? el._customDropdown.searchInput : el.closest('.custom-dropdown-wrapper').querySelector('.custom-dropdown-search')));
  await box.asElement().click();
  await page.locator('[role=listbox] [role=option]').filter({ hasText: new RegExp(`^\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) }).first().click();
}

/* ---------- marks, the crop and the capture ---------- */

/** What is drawn on screen that a number must not cover: the words, icons, pictures and fields in view (as rectangles). */
const contentRects = (page) => page.evaluate(() => {
  const out = [];
  const blocks = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const keep = (el, r) => {
    if (r.width < 1 || r.height < 1 || r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) return;
    // only what a reader can see: the topmost thing at its middle must be it (or part of it), not something laid over it
    const hit = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
    if (!hit || !(el === hit || el.contains(hit) || hit.contains(el))) return;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || Number(style.opacity) === 0) return;
    out.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim() || !n.parentElement || /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) keep(n.parentElement, r);
  }
  document.querySelectorAll('img, svg, canvas').forEach((el) => keep(el, el.getBoundingClientRect()));
  // a field's content is its text (or placeholder) and, in a list or search field, its arrow or clear button: not the whole box
  const measure = document.createElement('canvas').getContext('2d');
  document.querySelectorAll('input, select, textarea').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.type === 'hidden') return;
    blocks.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    const cs = getComputedStyle(el);
    const said = el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].text : '') : (el.value && el.type !== 'password' ? el.value : el.placeholder || '');
    measure.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const x = r.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const h = Math.min(r.height, parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4);
    keep(el, { left: x, top: r.top + (r.height - h) / 2, width: Math.max(4, measure.measureText(said).width), height: h, right: x + 4, bottom: r.bottom });
    if (el.tagName === 'SELECT' || el.type === 'search' || el.type === 'password') keep(el, { left: r.right - 34, top: r.top, width: 34, height: r.height, right: r.right, bottom: r.bottom });
  });
  // small controls and badges (a button, a chip, an avatar) count too, drawn or not with words in them
  document.querySelectorAll('button, a, [role=tab], [role=option], [role=menuitem], span, div, li').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 220 || r.height > 80 || r.width < 8 || r.height < 8) return;
    const st = getComputedStyle(el);
    const filled = st.backgroundColor !== 'rgba(0, 0, 0, 0)' || st.backgroundImage !== 'none';
    const lined = ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(st[`border${side}Width`]) > 0 && st[`border${side}Style`] !== 'none');
    if (filled || lined) keep(el, r);
  });
  return { content: out, blocks };
});

const overlap = (a, b, gap = 0) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;

/**
 * Where a mark's number goes. Never on the words, icon or picture of what it marks, or of anything else: it is the nearest free
 * place (outside the target and left of it where there is room, else above, right or below it, else inside it in a free
 * spot), clear of the rings of every marked target and of the other numbers, and inside the picture with a margin.
 */
function placeBadge(box, others, taken, content, blocks, vp, size) {
  // first with a clear margin round the words, then with a thin one where the page is tight
  return placeBadgeWith(box, others, taken, content, blocks, vp, size, 6) || placeBadgeWith(box, others, taken, content, blocks, vp, size, 2);
}

function placeBadgeWith(box, others, taken, content, blocks, vp, size, clear) {
  const m = 4;
  const reach = 40; // how far from the target a number may be put (the gap to its ring is limited again below)
  const left = Math.max(m, Math.floor(box.x - reach), Math.ceil((vp.left || 0) + 2));
  const top = Math.max(m, Math.floor(box.y - reach), Math.ceil(vp.top || 0));
  const right = Math.min(vp.width - m - size, Math.ceil(box.x + box.width + reach), Math.floor((vp.right || vp.width) - 2 - size));
  const bottom = Math.min(vp.height - m - size, Math.ceil(box.y + box.height + reach), Math.floor((vp.bottom || vp.height) - 2 - size));
  // the ring of another target is its edge: a number may lie inside a marked box (a menu's items inside the sidebar) but not on its ring
  const onRing = (r, o) => {
    // a small target is not to be entered at all; only a big one (the sidebar) may hold another mark's number
    if (o.h <= 90) return overlap(r, { x: o.x - 3, y: o.y - 3, w: o.w + 6, h: o.h + 6 });
    const outer = { x: o.x - 3, y: o.y - 3, w: o.w + 6, h: o.h + 6 };
    const inner = { x: o.x + 4, y: o.y + 4, w: o.w - 8, h: o.h - 8 };
    const inside = inner.w > 0 && inner.h > 0 && r.x >= inner.x && r.y >= inner.y && r.x + r.w <= inner.x + inner.w && r.y + r.h <= inner.y + inner.h;
    return overlap(r, outer) && !inside;
  };
  let best = null;
  for (let y = top; y <= bottom; y += 2) {
    for (let x = left; x <= right; x += 2) {
      const r = { x, y, w: size, h: size };
      if (taken.some((t) => overlap(r, t, 3))) continue;
      if (others.some((o) => onRing(r, o))) continue;
      if (content.some((c) => overlap(r, c, clear))) continue;
      // nor inside another field (only the free end of the field that is marked)
      if (blocks.some((b) => !(Math.abs(b.x - box.x) < 3 && Math.abs(b.y - box.y) < 3 && Math.abs(b.w - box.width) < 3) && overlap(r, b, 2))) continue;
      const cx = x + size / 2;
      const cy = y + size / 2;
      // the number belongs to its own ring: no more than 8 px from it (the gap between the two boxes)
      const gapX = Math.max(box.x - (x + size), 0, x - (box.x + box.width));
      const gapY = Math.max(box.y - (y + size), 0, y - (box.y + box.height));
      if (Math.hypot(gapX, gapY) > 8) continue;
      const insideTarget = cx > box.x && cx < box.x + box.width && cy > box.y && cy < box.y + box.height;
      // distance to the target's edge, and a preference for its left side, then the top
      const dx = Math.max(box.x - cx, 0, cx - (box.x + box.width));
      const dy = Math.max(box.y - cy, 0, cy - (box.y + box.height));
      const touches = overlap(r, { x: box.x, y: box.y, w: box.width, h: box.height }, 0);
      const cost = Math.hypot(dx, dy) + (insideTarget ? 36 : 0) + (touches ? 60 : 0) + (cx > box.x ? 8 : 0) + (cy < box.y + box.height / 2 ? 0 : 2) + Math.abs(cy - (box.y + box.height / 2)) / 40;
      if (!best || cost < best.cost) best = { x, y, cost };
    }
  }
  return best;
}

/** The numbered marks over their targets, in the app's brand colour (its tokens, so the dark capture re-colours them).
 *  Returns the area they cover, so the crop can take every mark in whole. */
async function drawMarks(page, marks, area) {
  if (!marks.length) return null;
  const found = [];
  for (const m of marks) found.push({ n: m.n, target: await find(page, m.target), what: describeTarget(m.target) });
  for (const f of found) await f.target.scrollIntoViewIfNeeded().catch(() => null);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const SIZE = 24;
  const vp = { ...page.viewportSize(), ...(area || {}) };
  const boxes = [];
  for (const f of found) {
    const box = await f.target.boundingBox();
    const seen = await f.target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit && (hit === el || el.contains(hit) || !!hit.closest('label, button, a, [role=option], [role=menuitem], [role=tab]'));
    });
    if (!box || !seen) throw new Error(`mark ${f.n} (${f.what}) is not on screen: drop it or split the picture`);
    // words with no padding of their own (a link, a line of code) get a little room, so the ring never cuts through them
    const tight = await f.target.evaluate((el) => {
      const st = getComputedStyle(el);
      return !/^(INPUT|SELECT|TEXTAREA|IMG|SVG)$/i.test(el.tagName) && el.textContent.trim() !== '' && parseFloat(st.paddingTop) < 2;
    });
    const room = tight && box.height <= 48 ? { x: box.x - 5, y: box.y - 4, width: box.width + 10, height: box.height + 8 } : box;
    boxes.push({ n: f.n, what: f.what, box: room });
  }
  const { content, blocks } = await contentRects(page);
  const taken = [];
  const drawn = boxes.map((b) => {
    const others = boxes.filter((o) => o !== b).map((o) => ({ x: o.box.x, y: o.box.y, w: o.box.width, h: o.box.height }));
    // the badge may sit on the box of its own target only where it is free of that target's words and icon (the content test)
    const spot = placeBadge(b.box, others, taken, content, blocks, vp, SIZE);
    if (!spot) throw new Error(`mark ${b.n} (${b.what}) has no free place for its number within 8 px of its ring: mark something else or split the picture`);
    taken.push({ x: spot.x, y: spot.y, w: SIZE, h: SIZE });
    return { n: b.n, box: b.box, badge: { left: spot.x, top: spot.y, size: SIZE } };
  });
  await page.evaluate((list) => {
    const layer = document.createElement('div');
    layer.setAttribute('data-guide-marks', '');
    Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483647' });
    for (const { n, box, badge } of list) {
      // the ring is a thin outline inside the target's own box, so neighbours never touch
      const ring = document.createElement('div');
      Object.assign(ring.style, {
        position: 'fixed', left: `${box.x + 1}px`, top: `${box.y + 1}px`, width: `${Math.max(4, box.width - 2)}px`, height: `${Math.max(4, box.height - 2)}px`,
        border: '2px solid rgb(var(--brand))', borderRadius: '8px', boxShadow: 'inset 0 0 0 1px rgb(var(--background))', boxSizing: 'border-box',
      });
      const dot = document.createElement('div');
      dot.textContent = String(n);
      Object.assign(dot.style, {
        position: 'fixed', left: `${badge.left}px`, top: `${badge.top}px`, width: `${badge.size}px`, height: `${badge.size}px`,
        borderRadius: '999px', background: 'rgb(var(--brand))', color: 'rgb(var(--brand-foreground))',
        font: '700 13px/24px system-ui, sans-serif', textAlign: 'center', boxShadow: '0 0 0 2px rgb(var(--background))',
      });
      layer.append(ring, dot);
    }
    document.body.append(layer);
  }, drawn);
  // what the marks cover, with a margin for the badge's halo
  const xs = drawn.flatMap((d) => [d.box.x, d.box.x + d.box.width, d.badge.left - 6, d.badge.left + d.badge.size + 6]);
  const ys = drawn.flatMap((d) => [d.box.y, d.box.y + d.box.height, d.badge.top - 6, d.badge.top + d.badge.size + 6]);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/** The lowest edge of what an element really holds (its last text, picture or control), so empty space under it is left out. */
const contentBottom = (el) => el.evaluate((root) => {
  const limit = root.getBoundingClientRect().bottom;
  let low = root.getBoundingClientRect().top;
  root.querySelectorAll('*').forEach((n) => {
    const r = n.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const style = getComputedStyle(n);
    if (style.visibility === 'hidden' || style.display === 'none') return;
    const leaf = !n.children.length || /^(IMG|SVG|CANVAS|INPUT|SELECT|TEXTAREA)$/i.test(n.tagName);
    if (leaf) low = Math.max(low, Math.min(r.bottom, limit));
  });
  return low;
});


/**
 * Where a picture may be cut without cutting through a row, a card, a line of words, a field or a button: the tops and bottoms of
 * what a reader reads as one piece, inside `root`, in the page's own coordinates. A cut is clean when no piece lies across it.
 */
const pieces = (page, rootSelector) => page.evaluate((sel) => {
  const root = document.querySelector(sel);
  if (!root) return null;
  const rects = [];
  const add = (r) => { if (r.width >= 2 && r.height >= 2) rects.push({ top: r.top, bottom: r.bottom }); };
  // decoration (the soft circles behind a tile) is not a piece: it is laid over nothing a reader reads
  const visible = (el) => { const st = getComputedStyle(el); return st.visibility !== 'hidden' && st.display !== 'none' && !(st.pointerEvents === 'none' && st.position === 'absolute'); };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim() || !n.parentElement || !visible(n.parentElement)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) add(r);
  }
  root.querySelectorAll('*').forEach((el) => {
    if (!visible(el)) return;
    const r = el.getBoundingClientRect();
    if (!r.width || r.height < 6) return;
    const tag = el.tagName;
    const st = getComputedStyle(el);
    const bordered = ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(st[`border${side}Width`]) > 0 && st[`border${side}Style`] !== 'none');
    const filled = st.backgroundColor !== 'rgba(0, 0, 0, 0)' || st.backgroundImage !== 'none';
    const card = el.parentElement && el.parentElement.matches('div.space-y-2, ul, ol, tbody');
    // a label and its field (with its hint) are one piece: a form never ends on a label with its box out of sight
    if (tag === 'LABEL' && el.parentElement) { const pr = el.parentElement.getBoundingClientRect(); if (pr.height <= 260) add(pr); }
    if (/^(IMG|SVG|CANVAS|INPUT|SELECT|TEXTAREA|BUTTON|TR|LI|DT|DD|LABEL)$/i.test(tag) || (card && r.height <= 260) || ((bordered || filled) && r.height <= 220)) add(r);
  });
  const top = root.getBoundingClientRect().top;
  return { rects, rootTop: top, rootBottom: root.getBoundingClientRect().bottom };
}, rootSelector);

const cleanAt = (rects, y) => !rects.some((r) => r.top < y - 1 && r.bottom > y + 1);
/** The lowest clean cut at or above `limit` (and not above `floor`), a little air under the last piece. */
function cleanBottom(rects, limit, floor) {
  const ys = rects.map((r) => r.bottom).filter((y) => y <= limit + 0.5 && y >= floor).sort((a, b) => b - a);
  for (const y of ys) {
    if (!cleanAt(rects, y)) continue;
    const next = rects.map((r) => r.top).filter((t) => t >= y - 1).sort((a, b) => a - b)[0];
    return y + Math.max(2, Math.min(10, (next === undefined ? 10 : next - y) - 2));
  }
  return null;
}
/** The first clean cut at or below `limit` that is at least `from`: used to take a mark in whole. */
function cleanBottomAfter(rects, from) {
  const ys = rects.map((r) => r.bottom).filter((y) => y >= from - 0.5).sort((a, b) => a - b);
  for (const y of ys) if (cleanAt(rects, y)) return y + 8;
  return from;
}
/** The first clean cut at or below `from` for a picture's top, so it never starts through a heading or a row. */
function cleanTop(rects, from) {
  const ys = [from, ...rects.map((r) => r.top).filter((t) => t >= from - 0.5)].sort((a, b) => a - b);
  for (const y of ys) {
    if (!cleanAt(rects, y - 4)) continue;
    // up to 16 px of the page's own background above the first piece, never reaching into the piece above it
    const prev = Math.max(from, ...rects.map((r) => r.bottom).filter((b) => b <= y + 0.5));
    return Math.max(from, y - Math.min(16, Math.max(4, y - prev - 2)));
  }
  return from;
}
function cleanTopBefore(rects, to) {
  const ys = rects.map((r) => r.top).filter((t) => t <= to + 0.5).sort((a, b) => b - a);
  for (const y of ys) if (cleanAt(rects, y - 4)) return y - 6;
  return to;
}

/** Where the picture is cut: the page without the empty space under it, the open dialog or sheet, the open menu, or one element.
 *  A cut through the page (not a dialog) is moved to a clean edge: it never goes through a row, a card, a line of words or a field. */
async function clipOf(page, crop, covered, height) {
  const vp = page.viewportSize();
  const phone = vp.width < 761;
  const whole = { x: 0, y: 0, width: vp.width, height: vp.height };
  let clip;
  let root = null;
  let limitY = vp.height;
  if (crop === 'viewport') clip = whole;
  else if (crop === 'page') {
    if (await page.locator('[role=dialog]:visible').count()) clip = whole;
    else {
      const bottom = await page.evaluate(() => {
        const main = document.getElementById('app-main');
        const last = main && main.lastElementChild;
        return last ? last.getBoundingClientRect().bottom : null;
      });
      // on a phone the bottom bar belongs to the picture; on a desktop the content's end, with some air under it
      clip = !bottom || phone ? whole : { ...whole, height: Math.min(vp.height, Math.ceil(bottom + 28)) };
      if (!phone) root = '#app-main';
    }
  } else {
    // `modal`: the open dialog or sheet, else the open menu
    const modal = (await page.locator('[role=dialog]:visible').count()) ? page.locator('[role=dialog]:visible').last() : page.locator('[role=menu]:visible').last();
    const el = crop === 'modal' ? modal : page.locator(crop).first();
    const box = await el.boundingBox();
    if (!box) throw new Error(`crop ${crop}: nothing on screen`);
    // a menu or an element is cut to itself (what lies beside it must not show); a dialog gets a little air
    const isMenu = crop === 'modal' && !(await page.locator('[role=dialog]:visible').count());
    const pad = crop === 'modal' && !isMenu ? 10 : 0;
    const bottom = Math.min(box.y + box.height, (await contentBottom(el)) + 24);
    let x = Math.max(0, box.x - pad);
    let y = Math.max(0, box.y - pad);
    let width = Math.min(vp.width - x, box.width + pad * 2);
    if (crop === '#app-main') {
      // the page's own background round the content, the same on each side (its padding, up to 16 px), never the sidebar
      const pb = await page.locator('#page').boundingBox();
      if (pb) {
        const m = Math.min(16, Math.max(0, box.x - pb.x), Math.max(0, pb.x + pb.width - (box.x + box.width)));
        x = box.x - m;
        width = box.width + m * 2;
        y = Math.max(pb.y, box.y - m);
      }
    }
    clip = { x, y, width, height: Math.min(vp.height - y, bottom - y + pad) };
    if (crop !== 'modal') {
      root = crop;
      if (phone) {
        const bar = await page.evaluate(() => { const b = document.getElementById('bottom-bar'); return b && b.getClientRects().length ? b.getBoundingClientRect().top : null; });
        if (bar) limitY = bar;
      }
    }
  }
  // `height:` keeps only the top of the crop (so a long page does not drag in what lies below)
  // (on a phone a list picture takes the screen down to the bottom bar, so its first cards show)
  if (height && !phone) clip = { ...clip, height: Math.min(clip.height, height) };
  // a picture of the page area never takes in the bars above and below it (the phone's header, tabs and bottom bar)
  if (root === '#app-main' || (root && root.startsWith('#app-main '))) {
    const pb = await page.locator('#page').boundingBox();
    if (pb) {
      const y = Math.max(clip.y, pb.y);
      clip = { ...clip, y, height: Math.max(1, Math.min(clip.y + clip.height, pb.y + pb.height) - y) };
      limitY = Math.min(limitY, pb.y + pb.height);
    }
  }
  let top = clip.y;
  let bottom = Math.min(clip.y + clip.height, limitY);
  if (root) {
    const p = await pieces(page, root);
    if (p && p.rects.length) {
      // a page scrolled under its top edge starts at the first whole piece
      if (clip.y <= top && p.rootTop < clip.y) top = cleanTop(p.rects, clip.y);
      const cut = cleanBottom(p.rects, bottom, top + (bottom - top) * 0.3);
      if (cut !== null) bottom = Math.min(cut, limitY);
      // every mark, with its number, is taken in whole, and the cut stays clean
      if (covered) {
        if (covered.y < top) top = Math.max(clip.y, cleanTopBefore(p.rects, covered.y));
        if (covered.y + covered.height > bottom) bottom = Math.min(limitY, cleanBottomAfter(p.rects, covered.y + covered.height));
      }
    }
  }
  clip = { ...clip, y: top, height: Math.max(1, bottom - top) };
  if (covered && crop !== 'viewport') {
    // every mark, with its number, is inside the picture
    const x = Math.max(0, Math.min(clip.x, covered.x));
    const y = Math.max(0, Math.min(clip.y, covered.y));
    const right = Math.min(vp.width, Math.max(clip.x + clip.width, covered.x + covered.width));
    const low = Math.min(vp.height, Math.max(clip.y + clip.height, covered.y + covered.height));
    clip = { x, y, width: right - x, height: low - y };
  }
  return clip;
}

/** A sheet or dialog whose form scrolls: shown to the end of its last whole field, so its footer never covers one halfway. */
async function fitDialog(page) {
  const found = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role=dialog]')].filter((d) => d.getClientRects().length);
    const dlg = dialogs[dialogs.length - 1];
    const body = dlg && dlg.querySelector('.overflow-y-auto');
    if (!body || body.scrollHeight <= body.clientHeight + 2) return false;
    body.scrollTop = 0;
    body.setAttribute('data-guide-body', '');
    return true;
  });
  if (!found) return;
  const p = await pieces(page, '[data-guide-body]');
  const box = await page.locator('[data-guide-body]').boundingBox();
  if (p && box) {
    const cut = cleanBottom(p.rects, box.y + box.height, box.y + box.height * 0.3);
    if (cut !== null && cut < box.y + box.height - 1) {
      await page.evaluate((h) => {
        const body = document.querySelector('[data-guide-body]');
        body.style.flex = 'none';
        body.style.height = `${h}px`;
        body.style.overflow = 'hidden';
      }, cut - box.y);
    }
  }
}

async function switchTheme(page, theme) {
  await page.evaluate((t) => import('/js/core/theme.js').then((m) => m.setTheme(t)), theme);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/* ---------- one picture on one device: the steps once, then light and dark ---------- */

async function takeDevice(browser, origin, shot, device) {
  const { spec } = shot;
  // a picture that locks or ends the session (`session: own`) signs in on its own; the rest share their account's session
  const session = spec.as === 'guest' ? null : spec.session === 'own' ? await loginInTurn(origin, spec.as) : await signIn(origin, spec.as);
  const host = new URL(origin).hostname;
  const ctx = await browser.newContext({
    viewport: SIZES[device],
    deviceScaleFactor: 2,
    isMobile: false,
    reducedMotion: 'reduce',
    colorScheme: 'light',
    locale: 'en-GB',
    timezoneId: 'Africa/Lagos',
    serviceWorkers: 'block',
    storageState: session ? { cookies: [{ name: 'ois_session', value: session, domain: host, path: '/', httpOnly: true, secure: false, sameSite: 'Strict', expires: Math.floor(Date.now() / 1000) + 3600 }], origins: [] } : undefined,
  });
  try {
    await ctx.clock.setFixedTime(PICTURE_TIME);
    await ctx.addInitScript(() => { try { window.localStorage.setItem('ois-theme', 'light'); } catch (_) { /* storage off */ } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(WAIT_MS);
    const requests = watchRequests(page);
    const open = spec.open.startsWith('#') ? `/app.html${spec.open}` : spec.open;
    if (spec.answers) await useAnswers(page, spec.answers);
    await page.goto(`${origin}${open}`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: QUIET });
    if (spec.open.startsWith('#')) await page.waitForSelector('#app-main > *');
    await settle(page, requests);
    for (const step of spec.do) {
      if (step.device && step.device !== device) continue;
      await doStep(page, step);
      await settle(page, requests);
    }
    if (await page.locator('[role=dialog]:visible').count()) await fitDialog(page);
    await maskAll(page, spec.mask);
    // the numbers stay inside the page area when the picture is of it (never over the sidebar beside it)
    let area = null;
    if (!['page', 'viewport', 'modal'].includes(spec.crop)) area = { sel: spec.crop };
    if (area) {
      const ab = await page.locator(area.sel).first().boundingBox();
      const pb = area.sel.startsWith('#app-main') ? await page.locator('#page').boundingBox() : null;
      area = ab ? { left: ab.x, right: ab.x + ab.width, ...(pb ? { top: pb.y, bottom: pb.y + pb.height } : {}) } : null;
    }
    const covered = await drawMarks(page, spec.marks, area);
    // what lies behind a dialog is hidden (the scrim then shows as plain colour, with no words cut across it)
    const dialogOpen = await page.locator('[role=dialog]:visible').count();
    if (spec.crop === 'modal' && dialogOpen) await page.addStyleTag({ content: '#shell { visibility: hidden !important; }' });
    const clip = await clipOf(page, spec.crop, covered, spec.height);
    const out = {};
    for (const theme of lib.THEMES) {
      if (theme === 'dark') await switchTheme(page, 'dark');
      const png = await page.screenshot({ type: 'png', clip, animations: 'disabled', caret: 'hide' });
      out[theme] = lib.shrinkPng(png);
    }
    return out;
  } finally {
    await ctx.close();
  }
}

async function takeShot(browser, origin, shot) {
  const started = Date.now();
  const devices = shot.spec.devices;
  const results = await Promise.all(devices.map((d) => takeDevice(browser, origin, shot, d).then((r) => [d, r], (err) => { throw new Error(`${d}: ${String(err.message).split('\n')[0]}`); })));
  const dir = path.join(lib.IMG, shot.chapter);
  fs.mkdirSync(dir, { recursive: true });
  let bytes = 0;
  results.forEach(([device, themes]) => lib.THEMES.forEach((theme) => {
    fs.writeFileSync(path.join(dir, `${shot.spec.id}.${device}.${theme}.png`), themes[theme]);
    bytes += themes[theme].length;
  }));
  return { ms: Date.now() - started, bytes };
}

async function main(argv) {
  const opts = options(argv);
  if (opts.help) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n/, '').replace(/^'use strict';\n/, '')); return 0; }
  let playwright;
  try { playwright = require('playwright'); } catch (_) {
    throw new Error("Playwright is not installed here. Use the machine's: NODE_PATH=$(npm root -g) npm run guide:shots (this script never installs it).");
  }
  const list = wanted(opts);
  if (!list.length) { console.log('guide:shots: nothing to take'); return 0; }
  const started = Date.now();
  const browser = await playwright.chromium.launch();
  const failed = [];
  const taken = [];
  let at = 0;
  const worker = async () => {
    while (at < list.length) {
      const shot = list[at]; at += 1;
      try {
        const r = await takeShot(browser, opts.url, shot);
        taken.push(shot);
        console.log(`  ${shot.chapter}/${shot.spec.id}  ${(r.ms / 1000).toFixed(1)} s  ${(r.bytes / 1024).toFixed(0)} KB`);
      } catch (err) {
        failed.push(`${shot.chapter}/${shot.spec.id}: ${err.message}`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(opts.jobs, list.length) }, worker));
  } finally {
    await browser.close();
  }
  // the hashes of what was taken, to find a picture whose spec or screen changes later
  const byChapter = new Map();
  taken.forEach((s) => byChapter.set(s.chapter, [...(byChapter.get(s.chapter) || []), s]));
  byChapter.forEach((shots, chapter) => {
    const all = lib.readShots(chapter);
    shots.forEach((s) => { all[s.spec.id] = { ...lib.hashesOf(s.spec), devices: s.spec.devices }; });
    lib.writeShots(chapter, all);
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (failed.length) {
    console.error(`guide:shots: ${failed.length} picture(s) not taken, ${taken.length} taken, ${seconds} s\n  ${failed.join('\n  ')}`);
    return 1;
  }
  console.log(`guide:shots: ${taken.length} picture(s) taken, ${taken.length * 4} captures at most, in ${seconds} s`);
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => { console.error(`guide:shots: ${err.message}`); process.exit(1); });
}

module.exports = { ACCOUNTS, wanted, main };
