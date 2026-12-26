-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Clients, their contacts and projects at every stage (every name, address and number is invented):
--   Fleet Tracker (FLT)          In Progress   lead lead1, member dev1
--   Greenfield Results (GFR)     In QA         lead lead1
--   Payroll Migration (PAY)      Planned       lead dev2; replaces the Legacy stub Old Payroll (Access)
--   Greenfield Website (GFW)     On Hold       lead dev2
--   Health Board Website (KHB)   Completed 27/02/2026      lead dev2
--   Lagoon Staff Portal (LSP)    Completed 30/05/2025      lead dev2; Fleet Tracker extends it
--   Riverside Loans App (RLA)    Cancelled     lead dev2
--   Old Payroll (Access)         Legacy stub, no prefix, no members
-- The demo administrator is on no project (an administrator reaches every project anyway, and the skeleton
-- walkthrough removes that account to prove production seeding). dev2 is not on Fleet Tracker or Greenfield Results.
-- Inserts only what is missing (by name).

INSERT INTO clients (name, notes)
SELECT v.name, v.notes FROM (
  SELECT 'Lagoon Logistics Ltd' AS name, 'Haulage across the south-west; pays on 30 days.' AS notes
  UNION ALL SELECT 'Greenfield Schools', 'Three campuses; term dates drive every release.'
  UNION ALL SELECT 'Kano State Health Board', NULL
  UNION ALL SELECT 'Riverside Microfinance', 'Loans and savings; strict about data staying in the country.'
  UNION ALL SELECT 'HICAD Systems (Internal)', 'Our own systems.'
) v WHERE NOT EXISTS (SELECT 1 FROM clients c WHERE c.name = v.name);

INSERT INTO client_contacts (client_id, name, role, email, phone, sort_order)
SELECT c.id, v.name, v.role, v.email, v.phone, v.sort_order FROM (
  SELECT 'Lagoon Logistics Ltd' AS client, 'Tunde Bakare' AS name, 'Operations Manager' AS role, 'tunde@lagoon.example' AS email, '+234 800 000 0101' AS phone, 10 AS sort_order
  UNION ALL SELECT 'Lagoon Logistics Ltd', 'Ngozi Eze', 'Finance', 'ngozi@lagoon.example', NULL, 20
  UNION ALL SELECT 'Greenfield Schools', 'Mrs Amina Bello', 'Head of ICT', 'amina@greenfield.example', '+234 800 000 0202', 10
  UNION ALL SELECT 'Riverside Microfinance', 'Chidi Okafor', 'IT Lead', 'chidi@riverside.example', NULL, 10
) v
JOIN clients c ON c.name = v.client
WHERE NOT EXISTS (SELECT 1 FROM client_contacts x WHERE x.client_id = c.id AND x.name = v.name);

INSERT INTO projects (name, client_id, project_type_id, engagement_type_id, status_id, description, start_date, end_date, completed_at, task_prefix)
SELECT v.name, c.id, t.id, e.id, s.id, v.description, v.start_date, v.end_date, v.completed_at, v.prefix FROM (
  SELECT 'Fleet Tracker' AS name, 'Lagoon Logistics Ltd' AS client, 'WEB_APP' AS type, 'NEW' AS eng, 'IN_PROGRESS' AS status,
         'Live positions, trips and fuel for 140 trucks, with a driver app.' AS description, '2026-03-02' AS start_date, NULL AS end_date, NULL AS completed_at, 'FLT' AS prefix
  UNION ALL SELECT 'Greenfield Results', 'Greenfield Schools', 'WEB_APP', 'IMPROVEMENT', 'IN_QA', 'Termly results and report cards for three campuses.', '2026-09-01', '2026-12-18', NULL, 'GFR'
  UNION ALL SELECT 'Payroll Migration', 'HICAD Systems (Internal)', 'WEB_APP', 'MIGRATION', 'PLANNED', 'Moves the old Access payroll onto the web.', '2027-01-11', NULL, NULL, 'PAY'
  UNION ALL SELECT 'Greenfield Website', 'Greenfield Schools', 'WEBSITE', 'NEW', 'ON_HOLD', 'The schools'' public site; waiting for the new brand.', '2026-06-02', NULL, NULL, 'GFW'
  UNION ALL SELECT 'Health Board Website', 'Kano State Health Board', 'WEBSITE', 'NEW', 'COMPLETED', 'Public site with clinic finder and news.', '2025-11-03', '2026-02-27', '2026-02-27 16:00:00', 'KHB'
  UNION ALL SELECT 'Lagoon Staff Portal', 'Lagoon Logistics Ltd', 'WEB_APP', 'NEW', 'COMPLETED', 'Leave, payslips and notices for 300 staff.', '2025-01-13', '2025-05-30', '2025-05-30 12:00:00', 'LSP'
  UNION ALL SELECT 'Riverside Loans App', 'Riverside Microfinance', 'MOBILE', 'NEW', 'CANCELLED', 'Stopped by the client before the build began.', '2025-08-04', NULL, NULL, 'RLA'
  UNION ALL SELECT 'Old Payroll (Access)', 'HICAD Systems (Internal)', NULL, NULL, 'LEGACY', 'A legacy stub: the old payroll database, kept so its server and files are on record.', NULL, NULL, NULL, NULL
) v
JOIN clients c ON c.name = v.client
JOIN ref_project_status s ON s.code = v.status
LEFT JOIN ref_project_type t ON t.code = v.type
LEFT JOIN ref_engagement_type e ON e.code = v.eng
WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.name = v.name);

INSERT IGNORE INTO project_members (project_id, user_id, role)
SELECT p.id, u.id, v.role FROM (
  SELECT 'Fleet Tracker' AS project, 'lead1' AS username, 'lead' AS role
  UNION ALL SELECT 'Fleet Tracker', 'dev1', 'member'
  UNION ALL SELECT 'Greenfield Results', 'lead1', 'lead'
  UNION ALL SELECT 'Payroll Migration', 'dev2', 'lead'
  UNION ALL SELECT 'Greenfield Website', 'dev2', 'lead'
  UNION ALL SELECT 'Health Board Website', 'dev2', 'lead'
  UNION ALL SELECT 'Lagoon Staff Portal', 'dev2', 'lead'
  UNION ALL SELECT 'Riverside Loans App', 'dev2', 'lead'
) v
JOIN projects p ON p.name = v.project
JOIN users u ON u.username = v.username;

INSERT IGNORE INTO project_links (from_project_id, to_project_id, link_type, notes)
SELECT a.id, b.id, v.link_type, v.notes FROM (
  SELECT 'Payroll Migration' AS from_name, 'Old Payroll (Access)' AS to_name, 'replaces' AS link_type, 'The new payroll takes over once the data is moved.' AS notes
  UNION ALL SELECT 'Fleet Tracker', 'Lagoon Staff Portal', 'extends', 'Drivers sign in with their staff portal accounts.'
) v
JOIN projects a ON a.name = v.from_name
JOIN projects b ON b.name = v.to_name;

INSERT INTO project_repos (project_id, url, provider_id, label, default_branch, is_primary)
SELECT p.id, v.url, rp.id, v.label, v.branch, v.is_primary FROM (
  SELECT 'Fleet Tracker' AS project, 'https://github.com/hicad-demo/fleet-tracker' AS url, 'GitHub' AS provider, 'Web app' AS label, 'main' AS branch, 1 AS is_primary
  UNION ALL SELECT 'Fleet Tracker', 'https://github.com/hicad-demo/fleet-infra', 'GitHub', 'Infrastructure', 'main', 0
  UNION ALL SELECT 'Greenfield Results', 'https://gitlab.com/hicad-demo/greenfield-results', 'GitLab', 'Web app', 'develop', 1
  UNION ALL SELECT 'Old Payroll (Access)', 'https://bitbucket.org/hicad-demo/old-payroll', 'Bitbucket', 'Access database', 'master', 1
) v
JOIN projects p ON p.name = v.project
JOIN ref_repo_provider rp ON rp.name = v.provider
WHERE NOT EXISTS (SELECT 1 FROM project_repos r WHERE r.project_id = p.id AND r.url = v.url);

INSERT IGNORE INTO project_stack (project_id, tech_stack_id)
SELECT p.id, t.id FROM (
  SELECT 'Fleet Tracker' AS project, 'TAILWIND' AS code
  UNION ALL SELECT 'Fleet Tracker', 'VANILLA_JS'
  UNION ALL SELECT 'Fleet Tracker', 'NODE'
  UNION ALL SELECT 'Fleet Tracker', 'MYSQL'
  UNION ALL SELECT 'Fleet Tracker', 'VPS'
  UNION ALL SELECT 'Greenfield Results', 'LARAVEL'
  UNION ALL SELECT 'Greenfield Results', 'MYSQL'
  UNION ALL SELECT 'Greenfield Results', 'CPANEL'
  UNION ALL SELECT 'Old Payroll (Access)', 'DOTNET'
  UNION ALL SELECT 'Old Payroll (Access)', 'MSSQL'
) v
JOIN projects p ON p.name = v.project
JOIN ref_tech_stack t ON t.code = v.code;
