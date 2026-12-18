-- Tasks (WP8): the Developer role's grants. Every Developer sees every task (the board, the list and My Tasks), adds
-- tasks and edits them; the service lets only the project's members, its leads and administrators add or change a
-- project's tasks, anyone who may see a task comment on it, only a comment's author edit it, and only an administrator
-- or one of the project's leads delete a task (CONVENTIONS.md, Access). Inserts only what is missing.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON (p.screen IN ('tasks.board', 'tasks.list') AND p.action IN ('view', 'add', 'edit'))
 WHERE r.name = 'Developer';
