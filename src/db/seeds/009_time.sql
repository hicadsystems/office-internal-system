-- Time tracking (WP10): the Developer role's grants and the edit window. Every Developer opens My Time and logs, edits
-- and deletes their own time (view, add, edit, delete), and opens Team Time (view); the service shows a lead the time of
-- the projects they lead, an administrator everyone's, and anyone else none (CONVENTIONS.md, Access).
-- Inserts only what is missing.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON (p.screen = 'time.mine' AND p.action IN ('view', 'add', 'edit', 'delete'))
                    OR (p.screen = 'time.team' AND p.action = 'view')
 WHERE r.name = 'Developer';

-- A placeholder until the owner sets it (CONVENTIONS.md, Open items): after this many days only an administrator adds
-- or changes an entry.
INSERT IGNORE INTO settings (setting_key, value, description) VALUES
  ('time.edit_days', '31', 'Days after which only an administrator adds or changes a time entry.');
