/*
 * export: the Export button of a list and its small dialog (a sheet on a phone): Excel or CSV, the rows and the columns the
 * file holds, and Download (WP12; docs/design/demo/27-exports.js).
 *
 *   exportButton({ what, columns, url, label })
 *     what      'Projects': the dialog's title is "Export Projects"
 *     columns   the file's columns, in words
 *     url       () => the export's address with the list's filters as they are now; the format is added here
 *     label     the button's text (default 'Export')
 *
 * The file is the server's: the list's own query, every row and never paged. The format chosen last stays chosen until the
 * page is reloaded.
 */
import { cx, h } from './html.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { button } from './button.js';
import { facts } from './facts.js';
import { openDialog } from './dialog.js';
import { toast } from './toast.js';
import { LABEL } from './classes.js';

const FORMATS = [['xlsx', 'Excel (.xlsx)', 'file-spreadsheet'], ['csv', 'CSV (.csv)', 'file-text']];
let format = 'xlsx';

export function exportButton({ what, columns, url, label = 'Export' }) {
  return button({ label, icon: 'file-spreadsheet', onClick: () => openExport({ what, columns, url }) });
}

function openExport({ what, columns, url }) {
  const choice = h('div', { className: 'flex gap-2', role: 'group', 'aria-label': 'Format' });
  const drawChoice = () => choice.replaceChildren(...FORMATS.map(([key, text, glyph]) => h('button', {
    type: 'button',
    'aria-pressed': String(key === format),
    className: cx('flex h-control flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-ctl px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15 phone:h-tap',
      key === format ? 'bg-brand text-brand-foreground shadow-btn' : 'border border-input bg-background hover:bg-subtle'),
    dataset: { format: key },
    onClick: () => { format = key; drawChoice(); choice.querySelector(`[data-format="${key}"]`).focus(); },
  }, [icon(glyph), text])));
  drawChoice();

  const dlg = openDialog({
    title: `Export ${what}`,
    size: 'sm',
    body: h('div', { className: 'grid gap-4' }, [
      h('div', {}, [h('span', { className: LABEL, text: 'Format *' }), choice]),
      facts([['Rows', 'The list as filtered: its search and filters, every page, not only the 10 on screen'], ['Columns', columns]]),
      h('p', { className: 'flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info' }, [
        icon('shield-check', 'icon mt-0.5 flex-none'),
        h('span', { text: 'An export is the list\'s own query, so it holds only what you may already see. No secret is ever in an export.' }),
      ]),
    ]),
  });
  const go = button({ label: 'Download', icon: 'download', variant: 'primary', onClick: download });
  dlg.setFooter([button({ label: 'Cancel', onClick: () => dlg.close() }), go]);

  async function download() {
    const address = url();
    go.disabled = true;
    try {
      await api.downloadFile(`${address}${address.includes('?') ? '&' : '?'}format=${format}`, `OIS_export.${format}`);
      dlg.close('downloaded');
      toast(`${what} exported: the list as filtered.`);
    } catch (err) {
      go.disabled = false;
      toast(err.message || 'The export could not be made.', 'error');
    }
  }
}
