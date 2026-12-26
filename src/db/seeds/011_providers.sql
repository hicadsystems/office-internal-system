-- The starting values of the Repo Providers, Server Providers and Registrars lookups. Inserts only what is missing (INSERT
-- IGNORE on each table's unique code and name), so a rerun changes nothing, and a value carried over from the records
-- keeps its own row. No row is a system row: the code depends on none of them. The Developer role is given no Static
-- Tables privilege (003_lookups.sql); the dropdowns read the lists through /api/lookups.

INSERT IGNORE INTO ref_repo_provider (code, name, color, sort_order) VALUES
  ('GITHUB', 'GitHub', 'brand', 10),
  ('GITLAB', 'GitLab', 'warning', 20),
  ('BITBUCKET', 'Bitbucket', 'info', 30),
  ('OTHER', 'Other', 'muted', 40);

INSERT IGNORE INTO ref_server_provider (code, name, color, sort_order) VALUES
  ('WHOGOHOST', 'Whogohost', 'brand', 10),
  ('CONTABO', 'Contabo', 'info', 20),
  ('AZURE', 'Azure', 'info', 30);

INSERT IGNORE INTO ref_registrar (code, name, color, sort_order) VALUES
  ('QSERVERS', 'Qservers', 'brand', 10),
  ('WHOGOHOST', 'Whogohost', 'brand', 20),
  ('NAMECHEAP', 'Namecheap', 'info', 30),
  ('GODADDY', 'GoDaddy', 'info', 40);
