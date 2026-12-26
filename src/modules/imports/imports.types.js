'use strict';

/*
 * The three imports and their template columns (WP5; D5's design, docs/design/demo/00d-data-ops.js IMPORT_TYPES).
 * One place: the template, the reading of a file, the review, the problem-rows file and the Imports page (through
 * GET /api/imports) all read this list.
 *
 *   type      the route's and the privilege's name: imports.<type>, action add
 *   label     the page's name for it (Clients, Projects, Servers)
 *   list      the screen the result's "Open ..." button goes to
 *   columns   in the template's order: { key, header, required, help, max, text, date }
 *             max   the most characters a value may have (a longer one is a problem row, never cut); a date and the
 *                   task key prefix have their own rule instead
 *             date  dd/mm/yyyy as text, or a real Excel date
 *             text  the template formats the column as text, so Excel keeps what is typed (a date as dd/mm/yyyy, a
 *                   phone number's leading 0 or +)
 *
 * A file's columns are matched by their header (any order, letter case and spacing ignored); a column the template
 * lacks is ignored.
 */
const TYPES = {
  clients: {
    type: 'clients',
    label: 'Clients',
    noun: ['client', 'clients'],
    list: 'clients',
    columns: [
      { key: 'name', header: 'Name', required: true, help: 'The client\'s name. Must not already exist.', max: 150 },
      { key: 'notes', header: 'Notes', required: false, help: 'Free text.', max: 5000 },
      { key: 'contactName', header: 'Contact Name', required: false, help: 'The main contact.', max: 150 },
      { key: 'contactRole', header: 'Contact Role', required: false, help: '', max: 100 },
      { key: 'contactEmail', header: 'Contact E-mail', required: false, help: 'A valid address.', max: 150 },
      { key: 'contactPhone', header: 'Contact Phone', required: false, help: '', max: 40, text: true },
    ],
  },
  projects: {
    type: 'projects',
    label: 'Projects',
    noun: ['project', 'projects'],
    list: 'projects',
    columns: [
      { key: 'name', header: 'Name', required: true, help: '', max: 150 },
      { key: 'client', header: 'Client', required: true, help: 'Matched by name; an unknown client is a problem row.', max: 150 },
      { key: 'taskPrefix', header: 'Task Key Prefix', required: true, help: '2 to 6 capital letters, unique.', text: true },
      { key: 'projectType', header: 'Project Type', required: true, help: 'A code or name from Static Tables.', max: 100 },
      { key: 'engagementType', header: 'Engagement Type', required: true, help: 'A code or name from Static Tables.', max: 100 },
      { key: 'status', header: 'Status', required: true, help: 'A code or name from Static Tables.', max: 100 },
      { key: 'lead', header: 'Lead', required: true, help: 'A username.', max: 50 },
      { key: 'startDate', header: 'Start Date', required: false, help: 'dd/mm/yyyy.', text: true, date: true },
      { key: 'endDate', header: 'End Date', required: false, help: 'dd/mm/yyyy.', text: true, date: true },
      { key: 'description', header: 'Description', required: false, help: '', max: 5000 },
    ],
  },
  servers: {
    type: 'servers',
    label: 'Servers',
    noun: ['server', 'servers'],
    list: 'servers',
    columns: [
      { key: 'name', header: 'Name', required: true, help: 'Must not already exist.', max: 100 },
      { key: 'provider', header: 'Provider', required: true, help: 'A code or name from Static Tables.', max: 100 },
      { key: 'address', header: 'IP or Panel URL', required: true, help: '', max: 255 },
      { key: 'os', header: 'Operating System', required: false, help: '', max: 100 },
      { key: 'renewalDate', header: 'Renewal Date', required: false, help: 'dd/mm/yyyy.', text: true, date: true },
      { key: 'notes', header: 'Notes', required: false, help: 'No passwords: those go in the vault.', max: 5000 },
    ],
  },
};

const TYPE_NAMES = Object.keys(TYPES);

/** The type, or null for a name that is not one. */
const typeOf = (name) => (Object.prototype.hasOwnProperty.call(TYPES, name) ? TYPES[name] : null);

/** A header as the file may write it, compared without case or extra spaces. */
const headerKey = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

module.exports = { TYPES, TYPE_NAMES, typeOf, headerKey };
