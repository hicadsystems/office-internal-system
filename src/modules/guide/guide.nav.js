'use strict';

/*
 * The navigation catalogue (public/js/core/nav.js) read on the server, so the guide knows which
 * screen each address opens and which privilege that needs. The file is plain ES module source with
 * no imports; its `export` keywords are dropped and it is run once in an isolated context. There is
 * one catalogue: a page added there is known to the guide at once.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const config = require('../../config');

let cached = null;

function load() {
  if (cached) return cached;
  const source = fs.readFileSync(path.join(config.publicDir, 'js', 'core', 'nav.js'), 'utf8').replace(/^export /gm, '');
  const context = vm.createContext({});
  vm.runInContext(`${source}\n;this.result = { AREAS, PAGES, matchPattern };`, context, { filename: 'nav.js' });
  cached = context.result;
  return cached;
}

/** The page an address opens ("projects/12", no #), or null. */
function pageFor(route) {
  const { PAGES, matchPattern } = load();
  const clean = String(route || '').replace(/^#\/?/, '').split('?')[0];
  return PAGES.find((p) => matchPattern(p.pattern, clean)) || null;
}

/** The action that opens a screen: the one its page asks for (view when it says nothing). */
function openAction(screen) {
  const page = load().PAGES.find((p) => p.screen === screen);
  return page ? page.action || 'view' : 'view';
}

/** Every screen id that has a page and a privilege (the guide's own pages and the Soon page have none). */
const screens = () => new Set(load().PAGES.filter((p) => !p.open && p.screen !== 'soon').map((p) => p.screen));

/** The keys of the modules in the menu, for a chapter's `module`. */
const moduleKeys = () => new Set(load().AREAS.flatMap((a) => a.modules.map((m) => m.key)));

module.exports = { pageFor, openAction, screens, moduleKeys };
