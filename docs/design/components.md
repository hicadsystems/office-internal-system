# OIS components

> **Frozen (owner, 10/12/2026):** the demo (`demo/01-kit.js`) is the approved standard and nobody changes it unless the
> owner asks. Two decisions the demo does not show are described below: the avatar's photo (*Avatar*) and the page size
> of 10 (*List view*, *Pager*).

The shared pieces the screens are built from: CIRERMS's kit, copied by S0. They are ES modules in `public/js/ui/`,
one per file, drawn only with the theme tokens. The demo (`demo/01-kit.js`) draws the same parts as HTML strings;
the last section says which part each D1 page uses. Every file starts with a
comment saying what it is for and what it does on a phone.

Import one file, or everything from `ui/index.js`:

```js
import { button, openDialog, toast } from '../ui/index.js';
```

Strings passed as content are always text, never HTML. Pass nodes for anything richer.

Layouts: `phone` means 760 px and below, `desktop` means 761 px and up, and `wide` means 1280 px and up.

## Helpers

| Name | Import | Signature |
|---|---|---|
| h | `ui/html.js` | `h(tag, attrs, children)` builds an element. `attrs` takes `className`, `text`, `dataset`, `onClick` and plain attributes; `children` takes nodes, strings or arrays. `core/dom.js` `el` is the same function |
| cx / fill | `ui/html.js` | `cx('a', cond && 'b')` joins classes; `fill(node, content)` replaces a node's children |
| media | `ui/media.js` | `isPhone()`, `isWide()`, `onLayout(fn)` returns an unsubscribe function |
| class strings | `ui/classes.js` | `CARD`, `INPUT`, `LABEL`, `TH`, `TD` for HTML templates |

## Buttons

`ui/button.js`

```js
button({ label, icon, iconAfter, variant, href, onClick, type, ariaLabel, className, disabled, attrs })
// variant: 'primary' (the main action, brand slate) | 'blue' (the slate second action: Print, Export) | 'danger' | 'outline' | 'ghost'
buttonClass('outline')                       // the class string, for templates
actionGroup([btnA, btnB], { stackOnPhone })  // a wrapping row; stackOnPhone stacks the buttons full width on a phone

button({ label: 'New Project', icon: 'plus', variant: 'primary', href: '#projects/new' });
button({ icon: 'download', ariaLabel: 'Export', variant: 'outline' }); // icon only
```

On a phone, buttons are 44 px tall.

## Page header

`ui/page-header.js`

```js
pageHeader({ title, subtitle, actions, phoneActions })
// phoneActions: 'stretch' (default, the buttons share the full width) | 'hide'

pageHeader({ title: 'Projects', subtitle: 'Every project from planned to delivered',
  actions: [exportBtn, newBtn], phoneActions: 'hide' });
```

The subtitle is hidden on phones. Each screen draws its own page header (the titles and subtitles are in
`core/nav.js` `PAGES`).

## Card

`ui/card.js`

```js
card({ title, actions, body, padded = true, className, as = 'section' })

card({ title: 'Recent Deployments', actions: [button({ label: 'View All', variant: 'ghost', href: '#projects' })],
  body: list, padded: false });
```

## Stat tile

`ui/stat-tile.js`

```js
statTile({ label, value, icon, tone, foot })   // tone: 'primary' | 'destructive' | 'secondary' | 'brand'

const t = statTile({ label: 'Members', value: 33, icon: 'users', tone: 'primary',
  foot: [h('a', { href: '#projects' }, [h('b', { className: 'text-foreground', text: '12' }), ' projects'])] });
t.setValue(34);
```

Lay tiles out with `grid grid-cols-4 gap-4 phone:grid-cols-2 phone:gap-3`.

## Pill

`ui/pill.js`

```js
pill('Current', 'success');    // tone: 'success' | 'warning' | 'info' | 'error' | 'neutral'
pillClass('neutral');          // the class string
```

## Avatar

`ui/avatar.js`

```js
avatar({ person, project, name, initials, src, size })
// project: { name, logoUrl } as the API returns a project (CONVENTIONS.md, API); shows the logo, else the project's current avatar
// person: { fullName, photoUrl } as the API returns a person (CONVENTIONS.md, API); name, initials and src still work
// size: 'xs' 32 px | 'sm' 36 | 'md' 40 | 'base' 44 (default) | 'lg' 48 | 'xl' 64 (56 on a phone) | '2xl' 80

avatar({ person: { fullName: 'Okonkwo Chukwuemeka', photoUrl: null }, size: 'xl' });   // shows "OC"
avatar({ person: { fullName: 'Okonkwo Chukwuemeka', photoUrl: '/api/profile/photo/7?v=1733830000' } });   // shows the photo
```

**One component for people and projects.** **A project's logo is the project's avatar everywhere** (owner, 10/12/2026; not
in the demo): `avatar({ project })` shows the uploaded logo when there is one and the current project avatar (initials or
icon) otherwise, same size and shape, falling back if the image cannot be loaded. Served by `GET /api/projects/:id/logo`
(`CONVENTIONS.md`, *Project logos*); WP3 builds it on WP1's component.

**Photos replace avatars everywhere** (owner, 10/12/2026; not in the demo, which draws initials). The component shows the
person's **photo when they have one** and their **initials when not**, at **the same size and in the same round shape**
(the photo fills the circle, `object-cover`); if the photo cannot be loaded it falls back to the initials. Every screen
that shows a person uses it, and none draws initials or an `<img>` by hand: the side menu's account button and the
account menu, Manage Users and the user dialogs, task assignees, mentions, comments and activity, project members and
leads, sprint boards, Team Time, the audit trail, search results, and any other place an avatar appears. `list-view.js`'s
card `avatar` option takes a person too. The photo is served only to signed-in users by `GET /api/profile/photo/:userId`
(`CONVENTIONS.md`, *Profile photos*); WP1 builds the component's change.

## Facts

`ui/facts.js`

```js
facts([[label, value], ...])   // one row per field: label left (about 40%), value right, divider under each row
                              // empty values show "N/A"; a value can be a node; `columns` is accepted and ignored
factPanels([{ title, rows, actions }])   // panels side by side on a wide page, brand-colour heading each; stack on a phone

facts([['Client', 'Lagoon Logistics Ltd'], ['Lead', 'Ifeoma Nwachukwu']]);
```

## Empty state

`ui/empty-state.js`

```js
emptyState({ icon, title, text, action })

emptyState({ icon: 'users', title: 'No Next of Kin Recorded',
  action: button({ label: 'Add Next of Kin', icon: 'plus', variant: 'outline' }) });
```

## Field

`ui/field.js`

```js
field({ label, control, optional, hint, error })
textInput({ name, type, value, placeholder, required, ...attrs })
selectInput({ name, options, value, placeholder = '-- Select --' })   // options: ['A'] or [{ value, label }]
setFieldError(scope, name, message)
setFieldErrors(scope, err.fields)      // clears the old errors, then shows the API's error.fields
clearFieldErrors(scope)

form.append(
  field({ label: 'Surname', control: textInput({ name: 'surname', required: true }) }),
  field({ label: 'Middle Name', optional: true, control: textInput({ name: 'middle_name' }) }),
  field({ label: 'Religion', control: selectInput({ name: 'religion_id', options: religions.map((r) => ({ value: r.id, label: r.name })) }) }),
);
```

`choices.js` turns every select into a searchable dropdown once it is on the page. After that:

- look the select up again with `querySelector('[name="religion_id"]')`;
- listen for `change` on a container, because the event fires on the dropdown's wrapper;
- read and set `.value` on the wrapper; setting it fires `change` when the value changes.

## Dialog and bottom sheet

`ui/dialog.js`: one component. It is a centred dialog on desktop and a bottom sheet on a phone.

```js
const dlg = openDialog({ title, body, footer, size = 'md', onClose, dismissible = true, initialFocus });
// size: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
dlg.body; dlg.footer; dlg.panel;
dlg.setTitle(t); dlg.setBody(nodes); dlg.setFooter(nodes); dlg.setDismissible(false); dlg.close(result);
await dlg.closed;
closeAllDialogs();   // the shell calls it on every page change

const dlg = openDialog({ title: 'Add Next of Kin', size: 'lg', body: form });
dlg.setFooter([
  button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }),
  button({ label: 'Save', icon: 'check', variant: 'primary', onClick: save }),
]);
```

- Esc, the scrim and the X close the top dialog. Dialogs can stack.
- Focus starts on the Close button, as in the demo, unless you pass `initialFocus`, and returns to where it was when the dialog closes.
- Tab stays inside the dialog.
- A link (`href="#..."`) inside the dialog closes it as it navigates; add `data-keep-open` to a link that should not.
- On a phone, the footer buttons stack and the last one is on top, so put the main action last.

## Confirm

`ui/confirm.js`

```js
if (await confirmDialog({ title: 'Reset 2FA', message: 'Their sessions end and they enrol again at next sign-in.',
  confirmLabel: 'Reset 2FA', danger: true })) { ... }
```

## Menu

`ui/menu.js`: on desktop a popover; on a phone a sheet of full-width buttons. The account menu is `variant: 'account'`
(`shell/session.js` `accountItems()`); the demo's copy of it is `openAccount()` in `docs/design/demo/02-shell.js`, built
to match (owner, 10/12/2026). The side menu keeps its scroll place across every redraw (`shell/rail.js`
`renderRail()`; the demo's `renderRail()`), and `tests/e2e/skeleton-walkthrough.js` checks both.

```js
attachMenu(trigger, items, { align = 'end', placement = 'bottom', width = 'w-44', title, subtitle })
// items: [{ label, icon, onSelect, href, tone: 'danger' }, { divider: true }] or a function returning them
openMenu(trigger, items, options)

const exportBtn = button({ label: 'Export', icon: 'download', iconAfter: 'chevron-down', variant: 'blue' });
attachMenu(exportBtn, [
  { label: 'Copy Rows', icon: 'copy', onSelect: copyRows },
  { label: 'Excel', icon: 'file-spreadsheet', onSelect: () => download('xlsx') },
]);
```

## Toast

`ui/toast.js`

```js
toast('Project saved.');                       // tone: 'success' (default) | 'error' | 'info' | 'warning'
toast(err.message, 'error', { timeout: 0 });  // 4200 ms by default (errors 6000); 0 keeps it until its X is pressed
```

Toasts never cover a dialog's buttons: on a phone they show full width at the top, under the header; on desktop they show at the bottom right, and at the top right while a dialog is open. They sit above a dialog's scrim. `core/dom.js`
`showToast` calls it.

## PDF preview

`ui/pdf-preview.js`: every printout opens in this dialog. Where the browser can show a PDF inline
(`navigator.pdfViewerEnabled`: desktop Chrome, Edge, Firefox, Safari) the PDF is shown by the browser's own viewer in an
`<iframe>` from a blob URL with `#toolbar=0&navpanes=0` (the toolbar hidden), so it is exactly the
downloaded PDF. Where it cannot (most phones) the pages are drawn by PDF.js (the `pdfjs-dist` package, served from our own
origin at `/vendor/pdfjs`, `worker-src 'self' blob:` in the CSP; no CDN) at 2x to 3x resolution with the PDF's own background.

```js
openPdfPreview({ url, title, filename })    // fetched through the api client, so the session applies
openPdfPreview({ blob, title, filename })   // or a PDF already in hand
```

A large dialog on desktop and a tall sheet on a phone (one page wide, no sideways scroll), the title in the head (and the
page count when the pages are drawn), the dialog following the theme, and only **Download PDF** (saves the file under its
name) and **Print** (prints the iframe's PDF, or the drawn pages from a hidden frame). `previewBlobModal` in `core/dom.js`
hands a PDF to it, so every place that opened a PDF does too.

## Toolbar

`ui/toolbar.js`

```js
const tb = toolbar({
  search: { placeholder: 'Official No or name', name: 'q' },
  filters: [{ name: 'rate', label: 'Rates', options: rates, placeholder: 'All Rates', width: 'w-56' }],
  noun: ['project', 'projects'],
  actions: [],
  onChange: (values) => list.reload({ resetPage: true }),   // search is debounced 300 ms
});
tb.el; tb.values(); tb.setCount(meta.total); tb.setOptions('rate', rates);
```

On a phone the filters fold into a **Filter** button that opens a sheet. Changes apply at once, and
**Show Results** closes the sheet.

## List view

`ui/list-view.js`: server paging, **10 rows a page** (owner, 10/12/2026), read from the API's `meta`. There is no
page-size picker. (The S0 code and the demo still say 25: WP1 changes `ui/pager.js`'s `PAGE_SIZE` and the server modules'
constants to 10, and the demo stays as drawn. Exports are not paged.) It shows a table on desktop and cards on a phone.

```js
const list = listView({
  columns: [
    { key: 'service_number', label: 'Official No' },
    { key: 'name', label: 'Name', render: (r) => `${r.surname} ${r.first_name}` },
    { key: 'rate_name', label: 'Rate' },
  ],
  load: ({ page, pageSize }) => api.get(`/api/projects?page=${page}&pageSize=${pageSize}&${filters}`),
  card: { title: (p) => p.name, subtitle: (p) => `${p.clientName} · ${p.leadName}` },
  rowKey: (r) => r.service_number,
  onPick: (r) => openRecord(r),
  empty: { icon: 'folder-kanban', title: 'No Projects Yet' },
  onLoaded: ({ meta }) => tb.setCount(meta.total),
});
list.el; list.reload({ resetPage: true }); list.setPage(2); list.rows(); list.meta(); list.setPicked(key);
```

- Defaults: the first column is muted and the second is bold. On a card, the second column is the title and the first is the subtitle.
- It loads page 1 straight away; pass `autoLoad: false` to wait for `list.reload()`.

### Table-only mode (owner, 09/12/2026)

Pass **no `card`** and the list is a table at every width: no cards on a phone. A column marked `phone: false`
hides below 760 px, and a column's `w` may carry a `phone:w-[..]` of its own. A row still opens the record's dialog.
This is the mode for lists of short, money-like rows (billing: Invoices, Rates and Billing Details) and any list where
a stack of cards would only repeat the table. On a phone keep two or three columns: the main one (with the detail a
person needs as small text under it), a status or pill, and the figure. Phone cells take `px-1.5` and the table
`text-sm` or `text-xs` for the figures, so `NGN 1,768,000.00` is never cut off at 360 px.

```js
listView({
  columns: [
    { key: 'number', label: 'Invoice', w: 'w-[15%] phone:w-[34%]', render: (x) => `${x.number}<span class="block text-xs desk:hidden">${x.client}</span>` },
    { key: 'client', label: 'Client', w: 'w-[21%]', phone: false },
    { key: 'total', label: 'Total', w: 'w-[16%] phone:w-[37%]', right: true, render: (x) => money(x.total) },
  ],
  load, rowKey, onPick: openInvoice, empty,           // no `card`: table-only
});
```

### Lists and tables on a phone (the layout rule)

**Text never stretches vertically.** A word is never broken across lines, and a column never gets so narrow that its
text runs down the screen one syllable a line ("Trac / ker / Ifeo / ma"). To keep it so:
- the main text column of a table gets at least about 10 characters of room at every width; a table inside a dialog
  or sheet counts the dialog's width, not the screen's;
- on a phone hide the secondary columns (`phone:hidden`) and fold what they said under the main cell as small text
  (`desk:hidden`), or move it into a label-and-value row (`facts`);
- never use `break-words`, `break-all` or `overflow-wrap:anywhere` to make a narrow column fit: widen it or drop a
  column instead; an ellipsis (`truncate`) is only for text that is repeated elsewhere (a client's name under a number);
- a footer row with a `colspan` over columns that a phone hides gets a phone-only cell of its own;
- money, pills and buttons are never cut off: they keep `whitespace-nowrap` and their column is wide enough.

`npm run layout:check` opens every demo page and every record's dialog at 360, 390, 820 and 1440 px and fails on a
broken word, text in a sliver, anything cut off or any sideways scroll (`scripts/checks/layout-rules.js`). Every
walkthrough runs the same rules against the real screens (`t.layoutIssues(page)` in `tests/e2e/helpers.js`).

## Summary strip

`ui/summary-strip.js` (built with WP11): a few figures on one surface, never separate cards.

```js
summaryStrip([{ label: 'Outstanding', value: money(6068000) }, { label: 'Overdue', value: money(4500000), tone: 'text-error' }, { label: 'Paid This Month', value: money(1000000), tone: 'text-success' }])
```

Side by side on a desktop (`grid-cols-3`, a hairline between); on a phone each figure is a label-and-value row inside
the same surface. Use it where a page opens with two to four totals (Invoices). The dashboard has its own tiles.

## Pager

`ui/pager.js`: used by the list view; standalone use:

```js
const p = pager({ meta, onPage: (n) => load(n) });
p.update(meta);
```

## List and record

`ui/list-record.js`: shows the picked record beside the list at 1280 px and up (the first row is picked
automatically), in a dialog from 761 to 1279 px, and in a bottom sheet on a phone.

```js
const view = listRecordView({
  list: { columns, load, card, rowKey, empty, onLoaded },     // listView options; onPick is taken over
  renderRecord: async (row) => projectCard(row),                // node or promise of one
  recordTitle: (row, { phone }) => (phone ? 'Project' : row.name),
  size: 'md',
});
view.el; view.list; view.reload({ resetPage: true }); view.pick(row); view.destroy();
```

## In-page tabs

`ui/tabs.js`: the record's ten tabs. They are chips on a phone, and the arrow keys move between them.

```js
const tabs = inPageTabs({
  tabs: [{ key: 'details', label: 'Details' }, { key: 'nok', label: 'Next of Kin', count: 2 }],
  active: 'details',
  onChange: (key) => showTab(key),
});
tabs.el; tabs.setActive('nok'); tabs.setCount('nok', 3); tabs.active();
```

## Scroll row

`ui/scroll-row.js`: a row of tabs or chips that scrolls sideways with no scrollbar showing; a mouse wheel
moves it too, then the page scrolls at either end. The module tabs, the record's tabs and the document
category chips use it. Not for tables, which keep their scrollbar.

```js
scrollRow(h('div', { className: 'flex gap-2 overflow-x-auto' }, chips));
```

## Stepper

`ui/stepper.js`: a form in steps. Keep all the steps' fields in the form and show only the
current one, so moving between steps keeps what was typed.

```js
const s = stepper({ steps: ['Basic Details', 'Contact', 'Health', 'Official'], current: 1, onStep: (n) => go(n) });
s.el; s.set(2); s.current();
```

## Completeness bar

`ui/progress.js`: red below 50%, amber to 79%, green from 80% (`.ois-progress-*`, `data-level`).

```js
const bar = completeness({ percent: 70 });   // "Record 70% complete", in the record head's band
bar.set(80);
levelFor(64);                                 // 'mid'
```

## Shell hooks

| What | Where |
|---|---|
| Areas, modules, tabs and every page's title, subtitle, back link and screen id | `public/js/core/nav.js` (`AREAS`, `MODULES`, `PAGES`, `describe(path)`) |
| Ctrl K and the search buttons | `public/js/core/search.js`: `openSearch()` calls the handler registered with `setSearchHandler(fn)`; the shell registers the palette in `public/js/shell/search-palette.js` |
| Signed-in user, sign out, account menu items | `public/js/shell/session.js` (`getUser()`, `signOut()`, `accountItems()`) |
| Routes to screens | `public/js/sections/app-shell.js` `SCREENS`: route pattern to the screen's mount function, which draws the whole screen (there are no HTML templates) |
| The phone header's title on a record | `public/js/shell/phone.js` `setPhoneTitle(text)` |
| Rail, module tabs, phone header, bottom bar and More sheet | `public/js/shell/rail.js`, `module-tabs.js`, `phone.js` |
| The menu's folding (open from 1000 px; below it an icon rail the toggle opens over the page, not remembered; wider, the toggle's fold is remembered) | `public/js/shell/rail.js` `toggleRail()`, `isFolded()`, `closeRailOverlay()`, `FOLD_BELOW`; the toggle in `sections/app-shell.js`. The standard is `docs/design/demo/02-shell.js` (`RAIL_FOLD_BELOW`) |

## Core helpers

| Name | File | What it does |
|---|---|---|
| `api.get / post / put / del / upload`, `downloadFile`, `fetchBlob` | `core/api.js` | Every request: the session token, JSON or form data, blob downloads, errors as `{ code, message, fields }` |
| `parseDisplayDate(text)`, `wireDateField(input)`, `formatDisplayDate(value)`, `toInputDate(value)`, `parseDisplayDateTime(text)`, `formatDisplayDateTime(value)`, `localDate()`, `localDateTime()` | `core/dates.js` | Dates are typed and shown as dd/mm/yyyy and sent as YYYY-MM-DD. `parseDisplayDate` returns the ISO date or `null` for a date that does not exist; `wireDateField` tidies a field when it loses focus. A form uses `dateInput()` or `dateTimeInput()` (`ui/field.js`), which add the calendar button |
| `getLookups()`, `optionsWithHeld(lookups, key, heldId)` | `core/lookups.js` | The dropdown lists, loaded once per visit, and one list as options with the value a record still holds |
| `el`, `clear`, `populateSelect`, `previewBlobModal`, `formatBytes` | `core/dom.js` | Small DOM helpers (`el` is `ui/html.js` `h`); `previewBlobModal` shows a PDF or image in the dialog |
| `icon(name, className)` | `core/icons.js` | One icon from the sprite |
| `setAccess({ privileges, user })`, `can(screen, action = 'view')`, `pageAllowed(page)`, `moduleVisible(m)`, `moduleHref(m)`, `visibleTabs(m)`, `homeHref()`, `hasFullAccess()` | `core/access.js` | What the signed-in person may open and do: the shell fills it from `/api/auth/me`; every menu, tab and button asks `can()`. The server checks the same privileges on every route |
| `startLock(session)`, `lockScreen(reason)`, `announceSignOut()` | `shell/lock.js` | The session lock: locks after the idle time or from Lock Screen in the account menu, unlocks with the password only, and locks, unlocks and signs out every open tab together |
| `openChangePassword({ forced })` | `shell/password.js` | Change Password (account menu) and the forced change before anything else opens for a new or reset account |
| `currentTheme()`, `setTheme(theme)`, `toggleTheme()`, `onThemeChange(fn)`, `bindThemeButton(button)` | `core/theme.js` | Light or dark. `bindThemeButton` makes a button the switch: it shows a moon or a sun and says the mode it switches to. `core/theme-boot.js` (a plain script in each page's `<head>`) sets the first one before the page draws |


## Printouts

Not a screen part: the printouts are Handlebars templates in `docs/design/printouts/` (see the "Printouts" section of `README.md`). The PDF preview above shows their pages (PDF.js); a printout's look comes from `printout.css`, not from the app's Tailwind tokens. The shared parts a template uses: `head` (page size, stylesheet), `header` (crest, name, title, subtitle, rule), `facts` (label and value rows), `datatable` (header row repeating on every page, rows kept whole, totals and group rows), `signatures`, and the Chromium footer template.

## Which part each D1 page uses

| Page | Parts |
|---|---|
| Sign In, 2FA step, first sign-in, Forgot Password | The sign-in page's own classes (`login-*` tokens); `toast` |
| Invoices | `pageHeader`, `summaryStrip`, `toolbar`, `listView` in table-only mode (seven columns on desktop; Invoice, Status and Total on a phone), `pill`; a row opens the invoice's dialog: `facts`, a lines table, a payments table, a History table |
| Rates and Billing Details | `pageHeader`, `listView` in table-only mode (a table of every client); a row opens a dialog with `facts` and the rates table (applies to, rate per hour, from, to, Current or Ended) |
| Every list (Projects, Clients, Works Done, Servers, Domains, Users, Roles, Audit Trail, each Static Table) | `pageHeader`, `toolbar` (search, filters, the Filter sheet on a phone), `listView` (four columns, cards on a phone, 10 a page), `pill`, `emptyState` (empty, loading, error), `rowTip` |
| A record (project, server) | `pageHeader`-like head row, `tabs` (chips on a phone), `card`, `facts`, `pill`, `avatar` |
| Every add and edit | `openDialog` (a bottom sheet on a phone), `field`, `textInput`, `selectInput` (searchable through `choices.js`), `setFieldErrors`, `toast` |
| Reopen, Reset 2FA, Reset Password, Deactivate, Remove, Delete | `confirmDialog` |
| One-time password, recovery codes | `openDialog` with a Copy button; shown once |
| Print | `openPdfPreview` (P1) with D3's printouts |
| Export | `downloadFile` (`core/api.js`) |
| Manage Roles' grid | Chips with `aria-pressed`, in `card`-like groups |
| Static Tables' colour | Six token swatches (a radio group of `pill`s) |
| Dashboard | Main tiles, the At a glance row and `card` lists |
| Account menu | `attachMenu` (a sheet on a phone) |
| Banners (offline, update) | Shell parts for X1 (`js/core/offline.js`, `js/core/pwa.js`) |
| The guide's panel, Back to Guide | Shell parts for G1 (`js/shell/guide-panel.js`, `guide-back.js`) |
