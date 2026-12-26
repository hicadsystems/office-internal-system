# Frontend

Vanilla JavaScript modules, Tailwind CSS and one component kit. No framework and no bundler: the browser loads the files in `public/` as they are.

## How a screen is served

`public/index.html` is the sign-in page and `public/app.html` is the shell. **A screen is not an HTML file.** It is a function that draws into the shell:

```text
/app.html#projects/12        the part after # is the route
   |
js/sections/app-shell.js     signs the person in, draws the menu and the bars
   |
js/core/router.js            finds the route in PAGES (js/core/nav.js)
   |                         { pattern, screen, view: { file, mount } }
js/sections/project-record.js   is loaded, and its mount function draws the page
```

- No match in `PAGES` goes to the dashboard.
- Without the page's privilege, the shell shows that the person has no access.
- `mount(outlet, { params, query, info })` draws into `outlet`. It may return a function, which runs when the person leaves the page: stop timers and remove listeners there.

## Where things are

| Folder | Holds |
|---|---|
| `js/core/` | the API client, the router, the menu and pages, privileges, dates, lookups, theme |
| `js/shell/` | the menu, tabs, phone bars, search, session lock, the guide's panel |
| `js/sections/` | the screens, one file each, and what a module's screens share (`<module>-common.js`) |
| `js/ui/` | the component kit |
| `css/`, `assets/` | the compiled CSS, the icons, the logo |

`js/core/choices.js` is the owner's own component. **Never edit it.**

## The component kit

Draw with the parts in `js/ui/`. They hold the look, both themes, the phone layout and the touch sizes. [components.md](../design/components.md) lists each with an example.

| Need | Use |
|---|---|
| An element | `h(tag, attrs, children)`. Strings are always text, never HTML |
| The page's title and buttons | `pageHeader` |
| A list | `toolbar` with `listView`: a table on a desktop, cards on a phone, paged by the server |
| Details | `facts`: label and value rows |
| Adding or editing | `openDialog` with `field`, `textInput`, `textArea`, `selectInput`, `toggleInput`. It is a sheet on a phone |
| A date, or a date and time | `dateInput`, `dateTimeInput`: typed as dd/mm/yyyy or picked from a calendar. Read them with `parseDisplayDate` and `parseDisplayDateTime` |
| A dropdown of a Static Table's values | `selectInput` with `optionsWithHeld(await getLookups(), 'registrars', heldId)`, so a value made inactive stays on the record that has it |
| A question before something is lost | `confirmDialog` |
| A result | `toast` |
| A status | `pill` |
| A PDF | `openPdfPreview`, never a new tab |
| Excel or CSV | `exportButton` |

**The design is fixed.** `docs/design/demo.html` is the standard: a screen matches it. A new look is designed and approved there before it is built.

### People and projects

One component draws both, everywhere:

```js
avatar({ person: task.assignee, size: 'sm' })   // the photo, or the initials
avatar({ project, size: 'sm' })                 // the logo, or the project's own avatar
```

Pass the person or the project as the API sent it. Never draw initials or an `<img>` by hand. A picture that does not load falls back by itself.

### The page size

Every list is **10 rows a page**. The number is written in two places, and nowhere else:

| Side | Constant |
|---|---|
| Server | `PAGE_SIZE` in `src/shared/paging.js`, through `pageOf(query)` |
| Browser | `PAGE_SIZE` in `public/js/ui/pager.js`, through `listView` |

Never write `10` in a screen or a service. Exports and printouts are not paged. A task board shows a column whole.

## Talking to the server

```js
import { api } from '../core/api.js';

const { data, meta } = await api.get('/api/projects?page=1');
await api.post('/api/projects', body);
```

`api` sends the cookie and the CSRF header, shows the lock screen when the session is locked, and goes to the sign-in page when it has ended. Never call `fetch` yourself. A failure is thrown as an error with `status`, `code`, `message` and `fields`:

```js
try {
  await api.post('/api/projects', body);
} catch (err) {
  if (err.fields) setFieldErrors(form, err.fields);   // under each field
  toast(err.message, 'error');
}
```

A list that cannot load must never look empty. `listView` does this already; a card of your own shows `emptyState({ icon: 'wifi-off', ... })` with the message.

Nothing secret goes in `localStorage`, `sessionStorage`, an address or a toast.

## Privileges on a screen

`can('projects.list', 'add')` from `js/core/access.js` decides whether to draw a button. It is a courtesy: the server checks again. Where a rule depends on the record, the server sends the answer with it (`canEdit`, `can.wipe`).

## Generated files

These are built, and committed. Nothing rebuilds them for you.

| You changed | Run | If you forget |
|---|---|---|
| A Tailwind class nobody used before, or `tailwind.config.js` | `npm run css:build` | the class does nothing |
| An icon that is not in the sprite | `npm run icons:build` | an empty space, and no error |
| The logo | `npm run icons:pwa` | the installed app keeps its old icon |

`npm run css:watch` rebuilds the CSS while you work.

Tailwind finds classes by reading the files, so write each one whole. `'bg-' + tone` is never found.

### Adding an icon

1. Add its [Lucide](https://lucide.dev/icons) name to `ICONS` in `scripts/build-icons.js`, under your module.
2. Run `npm run icons:build`.
3. Use it: `icon('rocket')`, or a component's `icon: 'rocket'`.

## Colours

Every colour is a token in `docs/design/tokens.css`, which `public/css/input.css` imports. Use its Tailwind name: `bg-background`, `text-muted-foreground`, `text-error`. No hex, no `rgb()`, no `bg-white`, no `text-gray-500`: CI refuses them in `public/`. The tokens change with the theme, so a screen drawn with them is right in both.

## Phones and narrow windows

- 760 px and below is the phone layout: `phone:` classes. 761 px and above: `desk:`.
- Below 1000 px the menu folds to icons by itself.
- **Nothing scrolls sideways**, no word is broken, and no column is so narrow that its text runs down the screen. A table shows about four columns, and a row opens the rest in a dialog.
- Controls are 44 px high on a phone.

## What the browser refuses

The Content Security Policy blocks inline scripts, `onclick=` attributes and anything from another site. Attach handlers in JavaScript, and put data on the page as text. One field drawn with `innerHTML` could give a revealed secret away.

## When you change a file

- In development nothing under `public/` is cached by the server. Because the app installs a service worker, a changed file counts as a new version: press **Reload** in the banner, or tick *Update on reload* in the browser's tools (Application, Service workers).
- Changing only what follows `#` does not reload the page.

## Before you finish

1. The page is in `nav.js` with the right screen ID, and the server guards the same one.
2. Desktop and phone, light and dark, looked at.
3. CSS and icons rebuilt.
4. The guide's section corrected, its pictures retaken (`npm run guide:shots -- --stale`), and `npm run guide:check` passes.
5. The walkthrough passes.
