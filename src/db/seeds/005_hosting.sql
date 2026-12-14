-- Hosting (WP4): the Developer role's grants and the renewal reminder settings. Inserts only what is missing.
--
-- Every Developer sees the servers, the domains and every project's environments, and logs deployments; the service
-- lets only the project's members (leads included) and administrators log one. Environments are added, changed and
-- decommissioned by an administrator or the project's lead (the service decides; the grants open the buttons).
-- Servers and domains are added and changed by administrators.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON (p.screen = 'hosting.servers' AND p.action = 'view')
                    OR (p.screen = 'hosting.domains' AND p.action = 'view')
                    OR (p.screen = 'hosting.deployments' AND p.action = 'add')
                    OR (p.screen = 'projects.environments' AND p.action IN ('view', 'add', 'edit'))
 WHERE r.name = 'Developer';

-- The renewal reminders (the daily job hosting.renewals): the first reminder this many days before a domain, a
-- hand-renewed SSL certificate or a server renews, and the second. Placeholder values until the owner sets them.
INSERT IGNORE INTO settings (setting_key, value, description) VALUES
  ('hosting.reminder_days', '30', 'Days before a renewal that the first reminder is e-mailed.'),
  ('hosting.reminder_days_final', '7', 'Days before a renewal that the second reminder is e-mailed.');
