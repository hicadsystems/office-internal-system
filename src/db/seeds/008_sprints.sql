-- Sprints (WP9): the Developer role's grants. Every Developer opens Backlog and Sprints (view), may add a sprint and
-- change one (add, edit); the service lets only administrators and the project's leads create, edit, start, complete and
-- delete a sprint, and the project's members move its tasks between the backlog and its planned or active sprints
-- (CONVENTIONS.md, Access). Delete is guarded by edit, since a lead holds the Developer role (as WP8's task delete).
-- Inserts only what is missing.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON (p.screen = 'sprints.backlog' AND p.action IN ('view', 'add', 'edit'))
 WHERE r.name = 'Developer';
