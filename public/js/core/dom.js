/*
 * dom: small helpers the screens share.
 *   el                ui/html.js h()
 *   clear(node)       empties a node
 *   populateSelect(select, items, { placeholder, valueKey, labelKey, selectedValue })
 *                     refills a select (or its searchable dropdown) from a lookup list
 *   formatBytes(n)    '182.4 KB'
 */
import { h } from '../ui/html.js';

export const el = h;

export function clear(node) {
  if (node) node.replaceChildren();
}

export function populateSelect(
  selectEl,
  items = [],
  { placeholder = '-- Select --', valueKey = 'id', labelKey = 'name', selectedValue = '' } = {}
) {
  if (!selectEl) return;
  selectEl.replaceChildren();

  if (placeholder !== null) {
    selectEl.appendChild(el('option', { value: '', text: placeholder }));
  }

  const target = selectedValue == null ? '' : String(selectedValue);
  for (const item of items) {
    const val = String(item[valueKey]);
    const opt = el('option', { value: val, text: item[labelKey] });
    if (target !== '' && val === target) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  }
}

export function formatBytes(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '-';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}
