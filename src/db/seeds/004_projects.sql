-- Projects (WP3): the Developer role's grants. Every Developer sees every project, client and work done, adds
-- projects and edits the ones they belong to (the service decides which: CONVENTIONS.md, Access). Clients are added
-- and changed by administrators; deleting a project is the administrators' alone. Inserts only what is missing.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON (p.screen = 'projects.list' AND p.action IN ('view', 'add', 'edit'))
                    OR (p.screen = 'projects.clients' AND p.action = 'view')
                    OR (p.screen = 'projects.works-done' AND p.action = 'view')
 WHERE r.name = 'Developer';
