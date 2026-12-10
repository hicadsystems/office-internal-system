/*
 * D5's data: the imports (WP5), the vault operations (WP7: the password import, the restore drills, the key
 * custodians) and the grants the new screens add to the privilege catalogue. All invented. No value in this file is a
 * credential: the password import's sample rows hold labels, scopes and column names only, never a value.
 */

/* ---- privileges for the new screens (administrators only: no grant for the Developer role) ---- */
CATALOGUE.splice(CATALOGUE.findIndex((m) => m.module === 'Administration') + 1, 0, {
  module: 'Imports (administrators only)',
  screens: [['imports.clients', 'Import Clients', ['add']], ['imports.projects', 'Import Projects', ['add']], ['imports.servers', 'Import Servers', ['add']], ['imports.secrets', 'Import Passwords', ['add']]],
});
CATALOGUE.find((m) => m.module === 'Vault').screens.push(['vault.operations', 'Restore Drill and Key Custody', ['view', 'add']]);
SETTINGS.find((g) => g.key === 'vault').items.push({ key: 'vault.drill_days', label: 'Warn when the last restore drill is older than', value: 90, unit: 'days', help: 'The Dashboard and the Restore Drill page warn the administrators when no drill is recorded within this time.' });
const DRILL_DAYS = 90;

/* ---- WP5: imports. Each type: its template's columns, and a sample file with good rows and problem rows ---- */
const IMPORT_TYPES = {
  clients: {
    label: 'Clients', icon: 'building-2', screen: 'imports.clients', list: 'clients', file: 'clients-to-import.xlsx',
    columns: [['Name', true, 'The client\'s name. Must not already exist.'], ['Notes', false, 'Free text.'], ['Contact Name', false, 'The main contact.'], ['Contact Role', false, ''], ['Contact E-mail', false, 'A valid address.'], ['Contact Phone', false, '']],
    ready: [['Harbour Point Logistics', 'Contact: Tola Fashola'], ['Sunrise Pharmacies', 'Contact: Hauwa Bello'], ['Metro Print Works', ''], ['Palm Grove Hotels', 'Contact: Ibe Chukwu'], ['Nexus Insurance', 'Contact: Linda Ojo'], ['Crescent Bakers', ''], ['Unity Cooperative', 'Contact: Femi Ariyo'], ['Delta Freight', ''], ['Orchid Salons', 'Contact: Chioma Eze'], ['Summit Legal', ''], ['Bluewater Fisheries', ''], ['Kingsway Motors', 'Contact: Seyi Ola']],
    problems: [[4, 'Name', 'Lagoon Logistics Ltd already exists (a duplicate of a client on file).'], [9, 'Name', 'Apex Realty already exists (a duplicate of a client on file).'], [15, 'Name', 'Empty: every client needs a name.'], [18, 'Contact E-mail', '"tola@harbour" is not a valid e-mail address.'], [21, 'Name', 'Sunrise Pharmacies is in the file twice (rows 3 and 21).']],
    total: 17,
  },
  projects: {
    label: 'Projects', icon: 'folder-kanban', screen: 'imports.projects', list: 'projects', file: 'projects-to-import.xlsx',
    columns: [['Name', true, ''], ['Client', true, 'Matched by name; an unknown client is a problem row.'], ['Task Key Prefix', true, '2 to 6 capital letters, unique.'], ['Project Type', true, 'A code or name from Static Tables.'], ['Engagement Type', true, 'A code or name from Static Tables.'], ['Status', true, 'A code or name from Static Tables.'], ['Lead', true, 'A username.'], ['Start Date', false, 'dd/mm/yyyy.'], ['End Date', false, 'dd/mm/yyyy.'], ['Description', false, '']],
    ready: [['Dispatch Console', 'Lagoon Logistics Ltd'], ['Pharmacy Stock', 'Riverside Microfinance'], ['Parent Portal v2', 'Greenfield Schools'], ['Ward Rounds App', 'Kano State Health Board'], ['Agent Commissions', 'Apex Realty'], ['Booking Widget', 'Kano State Health Board'], ['Fuel Cards', 'Lagoon Logistics Ltd'], ['Staff Rota', 'Greenfield Schools']],
    problems: [[3, 'Client', '"Harbour Point" is not a client on file. Add it first or fix the spelling.'], [5, 'Start Date', '"31/02/2026" is not a real date (use dd/mm/yyyy).'], [7, 'Task Key Prefix', 'FLT is already used by Fleet Tracker.'], [8, 'Status', '"Underway" is not a project status.'], [11, 'End Date', 'The end date is before the start date.'], [12, 'Lead', '"tolu" is not a user.']],
    total: 14,
  },
  servers: {
    label: 'Servers', icon: 'server', screen: 'imports.servers', list: 'servers', file: 'servers-to-import.xlsx',
    columns: [['Name', true, 'Must not already exist.'], ['Provider', true, ''], ['IP or Panel URL', true, ''], ['Operating System', false, ''], ['Renewal Date', false, 'dd/mm/yyyy.'], ['Notes', false, 'No passwords: those go in the vault.']],
    ready: [['vps-abuja-01', 'Contabo'], ['cp-shared-02', 'Whogohost'], ['vps-lagos-04', 'Contabo'], ['win-iis-02', 'Azure']],
    problems: [[3, 'Name', 'vps-lagos-01 already exists (a duplicate of a server on file).'], [5, 'Renewal Date', '"Dec 2026" is not a date (use dd/mm/yyyy).'], [6, 'Provider', 'Empty: every server needs a provider.'], [8, 'IP or Panel URL', '"203.0.113.999" is not a valid address.']],
    total: 8,
  },
};

/* ---- WP7: the one-time password import. A sample spreadsheet's headers and what each maps to ---- */
const VAULT_IMPORT = {
  file: 'current-passwords.xlsx',
  headers: ['System', 'Where', 'Login', 'Pwd', 'Port', 'Comments'],
  // the demo maps by template: header -> template field key (or 'label', 'scope', 'notes', '' for ignore)
  maps: { VPS: { System: 'label', Where: 'scope', Login: 'user', Pwd: 'password', Port: 'port', Comments: 'notes' }, CPANEL: { System: 'label', Where: 'scope', Login: 'user', Pwd: 'password', Port: '', Comments: 'notes' }, DATABASE: { System: 'label', Where: 'scope', Login: 'user', Pwd: 'password', Port: 'port', Comments: 'notes' }, GENERIC: { System: 'label', Where: 'scope', Login: '', Pwd: 'password', Port: '', Comments: 'notes' } },
  // rows: label, scope name as typed in the file, problem (null when fine). No value is in the file's sample, here or on screen.
  rows: [
    { n: 2, label: 'vps-lagos-03 root', scope: 'vps-lagos-02', kind: 'server', problem: null },
    { n: 3, label: 'cp-shared-01 cPanel (backup login)', scope: 'cp-shared-01', kind: 'server', problem: null },
    { n: 4, label: 'Clinic Bookings staging database', scope: 'Clinic Bookings · Development', kind: 'environment', problem: null },
    { n: 5, label: 'Greenfield Results production database', scope: 'Greenfield Results · Production', kind: 'environment', problem: null },
    { n: 6, label: 'Warehouse Portal staging login', scope: 'Warehouse Portal · Staging', kind: 'environment', problem: null },
    { n: 7, label: 'Payroll server admin', scope: 'payroll-pc', kind: 'server', problem: ['Where', '"payroll-pc" is not a server, project or environment on file.'] },
    { n: 8, label: '', scope: 'vps-lagos-01', kind: 'server', problem: ['System', 'Empty: every secret needs a label.'] },
    { n: 9, label: 'Fleet Tracker production database', scope: 'Fleet Tracker · Production', kind: 'environment', problem: ['Pwd', 'Empty: there is nothing to store.'] },
    { n: 10, label: 'Termii SMS', scope: 'Clinic Bookings', kind: 'project', problem: null },
    { n: 11, label: 'Registrar login (Qservers)', scope: 'Company', kind: 'company', problem: null },
    { n: 12, label: 'Termii SMS', scope: 'Clinic Bookings', kind: 'project', problem: ['System', 'A secret called "Termii SMS" already exists in this scope (row 10).'] },
  ],
};

/* ---- WP7: restore drills (newest first) and the key custodians. Names and dates only: never a secret ---- */
const DRILLS = [
  { id: 3, at: d(2026, 9, 2), by: 2, result: 'passed', notes: 'Q3 drill. Restored the 02/09 backup and the key copy onto a clean VPS; revealed the canary secret and it read correctly. 38 minutes.' },
  { id: 2, at: d(2026, 6, 4), by: 1, result: 'passed', notes: 'Q2 drill. Restore took 41 minutes; the runbook needed one correction (the key file path).' },
  { id: 1, at: d(2026, 3, 11), by: 1, result: 'partial', notes: 'First drill, before the vault held real data. The backup restored; the canary did not read until the key version was corrected. Repeated the same day: passed.' },
];
const CUSTODIANS = [
  { copy: 'A', userId: 1, since: d(2026, 3, 11), checked: d(2026, 9, 2) },
  { copy: 'B', userId: 2, since: d(2026, 3, 11), checked: d(2026, 6, 4) },
];
const lastDrill = () => DRILLS.slice().sort((a, b) => b.at - a.at)[0] || null;
const drillAge = () => { const l = lastDrill(); return l ? Math.floor((TODAY - l.at) / 86400000) : null; };
const drillOverdue = () => drillAge() === null || drillAge() > DRILL_DAYS;
const DRILL_RESULT = { passed: ['Passed', 'success', 'circle-check'], partial: ['Partly', 'warning', 'triangle-alert'], failed: ['Failed', 'error', 'circle-x'] };

/* ---- two tasks are late, so the Dashboard's overdue tile and the My Tasks filter show something to a person of each role ---- */
taskById('WHP-13').due = d(2026, 12, 9);
taskById('OIS-3').due = d(2026, 12, 9);
