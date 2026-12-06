-- The roles every environment has (S0). The privilege catalogue itself comes from each module's manifest
-- (src/modules/<module>/<module>.module.js) and is synced before the seed files run; the Administrator role
-- (full_access) is given every privilege by that sync. Each later package grants its own privileges to the
-- Developer role in its own seed file. Inserts only what is missing, so a rerun changes nothing.
INSERT IGNORE INTO roles (name, description, full_access) VALUES
  ('Administrator', 'Full access to every screen, billing and every secret', 1),
  ('Developer', 'Every project and task; edits their own work and the projects they belong to', 0);

-- Developer: the dashboard (an empty page until WP12)
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON p.screen = 'dashboard.home' AND p.action = 'view'
 WHERE r.name = 'Developer';
