-- Static Tables, settings and backups (WP2): the lookup tables' starting values and the System settings. Inserts only
-- what is missing (INSERT IGNORE on each table's unique code; settings on their key), so a rerun changes nothing and a
-- value someone has renamed, recoloured or made inactive is never overwritten.
--
-- is_system = 1 marks the rows the code depends on: one project status per category (Legacy included), one task status
-- per category, the Live and Staging environment types (Live is the production one), Succeeded and Failed deployments
-- and the Normal priority. They cannot be deleted, and their code and category cannot change.
-- The Developer role is given no Static Tables privilege: only administrators edit the lookups (the dropdowns read
-- them through /api/lookups, which needs no grant).

INSERT IGNORE INTO ref_project_status (code, name, category, color, sort_order, is_system) VALUES
  ('PLANNED', 'Planned', 'planned', 'info', 10, 1),
  ('IN_PROGRESS', 'In Progress', 'active', 'brand', 20, 1),
  ('IN_QA', 'In QA', 'active', 'warning', 30, 0),
  ('ON_HOLD', 'On Hold', 'on_hold', 'muted', 40, 1),
  ('COMPLETED', 'Completed', 'completed', 'success', 50, 1),
  ('CANCELLED', 'Cancelled', 'cancelled', 'error', 60, 1),
  ('LEGACY', 'Legacy', 'legacy', 'muted', 70, 1);

INSERT IGNORE INTO ref_task_status (code, name, category, color, sort_order, is_system) VALUES
  ('BACKLOG', 'Backlog', 'todo', 'muted', 10, 0),
  ('TODO', 'To Do', 'todo', 'info', 20, 1),
  ('IN_PROGRESS', 'In Progress', 'in_progress', 'brand', 30, 1),
  ('IN_REVIEW', 'In Review', 'in_progress', 'warning', 40, 0),
  ('DONE', 'Done', 'done', 'success', 50, 1);

INSERT IGNORE INTO ref_environment_type (code, name, is_production, color, sort_order, is_system) VALUES
  ('LIVE', 'Live', 1, 'error', 10, 1),
  ('STAGING', 'Staging', 0, 'warning', 20, 1),
  ('DEV', 'Development', 0, 'info', 30, 0);

INSERT IGNORE INTO ref_tech_stack (code, name, category, color, sort_order) VALUES
  ('TAILWIND', 'Tailwind CSS', 'frontend', 'info', 10),
  ('VANILLA_JS', 'Vanilla JS', 'frontend', 'info', 20),
  ('REACT', 'React', 'frontend', 'info', 30),
  ('NODE', 'Node.js', 'backend', 'success', 40),
  ('LARAVEL', 'Laravel', 'backend', 'success', 50),
  ('DOTNET', '.NET', 'backend', 'success', 60),
  ('MYSQL', 'MySQL', 'database', 'warning', 70),
  ('MSSQL', 'SQL Server', 'database', 'warning', 80),
  ('CPANEL', 'cPanel', 'hosting', 'brand', 90),
  ('VPS', 'VPS', 'hosting', 'brand', 100);

INSERT IGNORE INTO ref_project_type (code, name, color, sort_order) VALUES
  ('WEB_APP', 'Web Application', 'brand', 10),
  ('WEBSITE', 'Website', 'info', 20),
  ('MOBILE', 'Mobile App', 'success', 30),
  ('API', 'API / Integration', 'warning', 40),
  ('DESKTOP', 'Desktop App', 'muted', 50);

INSERT IGNORE INTO ref_engagement_type (code, name, color, sort_order) VALUES
  ('NEW', 'New', 'brand', 10),
  ('IMPROVEMENT', 'Improvement', 'info', 20),
  ('MIGRATION', 'Migration', 'warning', 30),
  ('MAINTENANCE', 'Maintenance', 'success', 40);

INSERT IGNORE INTO ref_deployment_status (code, name, color, sort_order, is_system) VALUES
  ('OK', 'Succeeded', 'success', 10, 1),
  ('FAILED', 'Failed', 'error', 20, 1),
  ('ROLLED_BACK', 'Rolled Back', 'warning', 30, 0);

INSERT IGNORE INTO ref_task_type (code, name, color, sort_order) VALUES
  ('FEATURE', 'Feature', 'brand', 10),
  ('BUG', 'Bug', 'error', 20),
  ('CHORE', 'Chore', 'muted', 30),
  ('SUPPORT', 'Support', 'info', 40);

INSERT IGNORE INTO ref_task_priority (code, name, color, sort_order, is_system) VALUES
  ('URGENT', 'Urgent', 'error', 10, 0),
  ('HIGH', 'High', 'warning', 20, 0),
  ('NORMAL', 'Normal', 'info', 30, 1),
  ('LOW', 'Low', 'muted', 40, 0);

-- Settings: the company's time zone (the printouts' footer reads it, from P1), and the age after which
-- the vault's restore drill is overdue (D5; WP7 shows the warning). Placeholder values until the owner sets them.
INSERT IGNORE INTO settings (setting_key, value, description) VALUES
  ('system.time_zone', 'Africa/Lagos', 'The company''s time zone (an IANA name such as Africa/Lagos).'),
  ('vault.drill_days', '90', 'Days after which the last restore drill is overdue.');
