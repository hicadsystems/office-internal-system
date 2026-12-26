/*
 * clients (projects.clients): the Clients page, drawn to the demo (docs/design/demo/20-projects.js, viewClients and
 * openClient). The companies we build for, 10 a page from the server: client, main contact, projects and active
 * projects; search. A row opens the client in a dialog (a bottom sheet on a phone): its notes, its projects (each with
 * its avatar: the logo, else its own) as links, and its contacts as cards with Add Contact. New Client, Edit and Delete
 * with the grants; a client with projects is never deleted (the server refuses, 409 CLIENT_HAS_PROJECTS).
 * A contact's card opens it for editing or removing (not in the demo: the brief's "contacts").
 *
 *   mountClients(outlet, { info, query })   (the page's `view` in core/nav.js); ?open=<id> opens that client's dialog
 *                                           (a Ctrl K result, WP5)
 *
 * Export (Excel and CSV, WP12) holds every client the search matches.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { emptyState } from '../ui/empty-state.js';
import { field, textInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { exportButton } from '../ui/export-dialog.js';
import { rowTooltip } from './admin-common.js';

const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15';

export async function mountClients(outlet, { info, query = {} } = {}) {
  const allow = { add: can('projects.clients', 'add'), edit: can('projects.clients', 'edit'), del: can('projects.clients', 'delete') };
  const addBtn = allow.add ? button({ label: 'New Client', icon: 'plus', variant: 'primary', onClick: () => clientForm(null) }) : null;
  const params = (extra = {}) => {
    const qs = new URLSearchParams(extra);
    const { q } = tb.values();
    if (q) qs.set('q', q);
    return qs;
  };
  const exportBtn = exportButton({ what: 'Clients', columns: 'Name, notes, main contact, number of projects', url: () => `/api/projects/clients/export?${params()}` });
  const header = pageHeader({ title: info ? info.title : 'Clients', subtitle: info ? info.subtitle : '', actions: [exportBtn, addBtn].filter(Boolean) });

  const tb = toolbar({
    search: { placeholder: 'Search clients', name: 'q' },
    noun: ['client', 'clients'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  const lv = listView({
    columns: [
      { key: 'name', label: 'Client', headClassName: 'w-[36%]', className: 'text-foreground', render: (c) => h('b', { className: 'font-semibold', text: c.name }) },
      {
        key: 'contact',
        label: 'Main Contact',
        headClassName: 'w-[32%]',
        className: 'font-normal',
        render: (c) => (c.mainContact
          ? h('span', { className: 'block min-w-0' }, [h('span', { className: 'block truncate', text: c.mainContact.name }), c.mainContact.role ? h('span', { className: 'block truncate text-xs text-muted-foreground', text: c.mainContact.role }) : null])
          : h('span', { className: 'text-muted-foreground', text: '-' })),
      },
      { key: 'projectCount', label: 'Projects', headClassName: 'w-[16%] text-right', className: 'text-right', render: (c) => String(c.projectCount) },
      { key: 'activeCount', label: 'Active', headClassName: 'w-[16%] text-right', className: 'text-right', render: (c) => String(c.activeCount) },
    ],
    load: ({ page }) => api.get(`/api/projects/clients?${params({ page: String(page) })}`),
    onPick: (c) => openClient(c.id),
    card: {
      avatarNode: () => h('span', { className: 'flex h-10 w-10 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground' }, icon('building-2')),
      title: (c) => c.name,
      subtitle: (c) => `${c.projectCount} ${c.projectCount === 1 ? 'project' : 'projects'}${c.mainContact ? ` · ${c.mainContact.name}` : ''}`,
    },
    empty: { icon: 'building-2', title: 'No Clients Found', text: 'Add a client before its first project.' },
    onLoaded: ({ meta }) => tb.setCount(meta.total),
  });
  rowTooltip(lv.el);
  outlet.replaceChildren(header, tb.el, lv.el);
  if (query.open) openClient(query.open);

  // ---- a client's dialog
  async function openClient(id) {
    let c;
    try {
      c = (await api.get(`/api/projects/clients/${id}`)).data;
    } catch (err) {
      toast(err.message || 'Could not open the client.', 'error');
      return;
    }
    const dlg = openDialog({ title: c.name, size: 'lg', body: clientBody(c) });
    function redraw(next) {
      c = next;
      dlg.setTitle(c.name);
      dlg.setBody(clientBody(c));
    }
    function clientBody(x) {
      const projects = x.projects.length
        ? h('span', { className: 'flex flex-wrap gap-x-3 gap-y-1.5' }, x.projects.map((p) => h('a', { href: `#projects/${p.id}`, className: 'inline-flex items-center gap-1.5 text-brand hover:underline' }, [avatar({ project: p, size: 'xs', className: 'h-6 w-6 text-2xs' }), p.name])))
        : null;
      const contacts = x.contacts.length
        ? h('ul', { className: 'mt-2 grid grid-cols-2 gap-3 phone:grid-cols-1' }, x.contacts.map((k) => {
          const inner = [
            h('div', { className: 'flex items-center gap-2' }, [
              avatar({ name: k.name, size: 'xs' }),
              h('span', { className: 'min-w-0 flex-1' }, [h('b', { className: 'block truncate', text: k.name }), h('span', { className: 'block truncate text-xs text-muted-foreground', text: k.role || '' })]),
              allow.edit ? button({ icon: 'pencil', variant: 'ghost', ariaLabel: `Edit ${k.name}`, onClick: () => contactForm(x, k) }) : null,
            ]),
            h('div', { className: 'mt-2 space-y-1 text-xs' }, [
              k.email ? h('a', { href: `mailto:${k.email}`, className: 'flex items-center gap-1.5 text-brand hover:underline' }, [icon('mail', 'icon h-3.5 w-3.5'), k.email]) : null,
              k.phone ? h('span', { className: 'flex items-center gap-1.5 text-muted-foreground' }, [icon('phone', 'icon h-3.5 w-3.5'), k.phone]) : null,
            ]),
          ];
          return h('li', { className: 'rounded-card border border-border/70 p-3 text-sm', dataset: { contact: k.name } }, inner);
        }))
        : h('div', { className: 'mt-2 rounded-card border border-dashed border-border' }, emptyState({ icon: 'users', title: 'No Contacts Yet' }));
      return h('div', {}, [
        facts([['Notes', x.notes], ['Projects', projects]]),
        h('div', { className: 'mt-4 flex items-center justify-between' }, [
          h('h3', { className: 'text-sm font-semibold', text: 'Contacts' }),
          allow.edit ? button({ label: 'Add Contact', icon: 'user-plus', onClick: () => contactForm(x, null) }) : null,
        ]),
        contacts,
      ]);
    }
    dlg.setFooter([
      allow.del ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove(c) }) : null,
      button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() }),
      allow.edit ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => clientForm(c, redraw) }) : null,
    ].filter(Boolean));

    async function remove(x) {
      if (x.projectCount > 0) {
        await confirmDialog({ title: 'Delete Client', message: `${x.name} has projects, so it cannot be deleted. A client with no projects can be.`, confirmLabel: 'OK', icon: 'circle-alert' });
        return;
      }
      const ok = await confirmDialog({ title: 'Delete Client', message: `Delete ${x.name} and its contacts? This cannot be undone.`, confirmLabel: 'Delete', danger: true });
      if (!ok) return;
      try {
        await api.del(`/api/projects/clients/${x.id}`);
        dlg.close('deleted');
        lv.reload();
        toast(`${x.name} deleted.`);
      } catch (err) {
        toast(err.message || 'Could not delete the client.', 'error');
      }
    }

    function contactForm(x, k) {
      const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
        field({ label: 'Name *', control: textInput({ name: 'name', value: k ? k.name : '', maxlength: '150' }) }),
        field({ label: 'Role', optional: true, control: textInput({ name: 'role', value: k ? k.role || '' : '', maxlength: '100' }) }),
        field({ label: 'E-mail', optional: true, control: textInput({ name: 'email', type: 'email', value: k ? k.email || '' : '', maxlength: '150' }) }),
        field({ label: 'Phone', optional: true, control: textInput({ name: 'phone', type: 'tel', value: k ? k.phone || '' : '', maxlength: '40' }) }),
      ]);
      const cd = openDialog({ title: k ? 'Edit Contact' : 'Add Contact', size: 'md', body: form, initialFocus: 'input[name="name"]' });
      const save = button({ label: k ? 'Save' : 'Add Contact', icon: k ? 'check' : 'user-plus', variant: 'primary', onClick: () => submit() });
      const del = k ? button({ label: 'Remove', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => removeContact() }) : null;
      cd.setFooter([del, button({ label: 'Cancel', variant: 'outline', onClick: () => cd.close() }), save].filter(Boolean));
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
      const v = (n) => form.querySelector(`[name="${n}"]`).value;
      async function submit() {
        clearFieldErrors(form);
        const body = { name: v('name'), role: v('role'), email: v('email'), phone: v('phone') };
        save.disabled = true;
        try {
          const next = (k ? await api.put(`/api/projects/clients/${x.id}/contacts/${k.id}`, body) : await api.post(`/api/projects/clients/${x.id}/contacts`, body)).data;
          cd.close('saved');
          redraw(next);
          lv.reload();
          toast(k ? 'Contact saved.' : 'Contact added.');
        } catch (err) {
          save.disabled = false;
          if (err.fields) setFieldErrors(form, err.fields);
          toast(err.message || 'Could not save the contact.', 'error');
        }
      }
      async function removeContact() {
        const ok = await confirmDialog({ title: 'Remove Contact', message: `Remove ${k.name} from ${x.name}'s contacts?`, confirmLabel: 'Remove', danger: true });
        if (!ok) return;
        try {
          const next = (await api.del(`/api/projects/clients/${x.id}/contacts/${k.id}`)).data;
          cd.close('removed');
          redraw(next);
          lv.reload();
          toast('Contact removed.');
        } catch (err) {
          toast(err.message || 'Could not remove the contact.', 'error');
        }
      }
    }
  }

  // ---- New Client and Edit Client
  function clientForm(c, after) {
    const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Name *', control: textInput({ name: 'name', value: c ? c.name : '', maxlength: '150' }) }),
      field({ label: 'Notes', optional: true, control: h('textarea', { name: 'notes', rows: '3', className: TEXTAREA, maxlength: '5000' }, c ? c.notes || '' : '') }),
    ]);
    const dlg = openDialog({ title: c ? 'Edit Client' : 'New Client', size: 'md', body: form, initialFocus: 'input[name="name"]' });
    const save = button({ label: c ? 'Save' : 'Add Client', icon: c ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      clearFieldErrors(form);
      const body = { name: form.querySelector('[name="name"]').value, notes: form.querySelector('[name="notes"]').value };
      save.disabled = true;
      try {
        const saved = (c ? await api.put(`/api/projects/clients/${c.id}`, body) : await api.post('/api/projects/clients', body)).data;
        dlg.close('saved');
        lv.reload({ resetPage: !c });
        toast(c ? 'Client saved.' : `${saved.name} added.`);
        if (after) after(saved);
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not save the client.', 'error');
      }
    }
  }
}
