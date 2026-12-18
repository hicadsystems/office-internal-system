-- UP
-- Tasks (WP8): the work items of a project and the discussion on them.
--
-- tasks
--   project_id, number   the key: the project's task prefix and this number (FLT-42). A new task takes the project's
--                        next number inside its transaction (SELECT ... FOR UPDATE on the project row, then
--                        projects.task_counter + 1), so two tasks made at once never share one. A number is never
--                        reused, not even after a delete: the counter only goes up and a deleted task keeps its row.
--   title, description   what to do (the description is optional).
--   task_type_id, status_id, priority_id   lookups (Static Tables). Code reads a status's category (todo,
--                        in_progress, done), never its name: a done task is one whose status is in the done category.
--   assignee_id          who does it (NULL: unassigned). reporter_id: who added it.
--   due_date             optional; the daily job tasks.due reads it.
--   parent_id            the task this one is a subtask of (NULL: a task). One level deep: the service refuses a
--                        subtask of a subtask, and a task that has subtasks becoming one.
--   deleted_at           soft delete (an administrator or one of the project's leads): every list leaves it out, its
--                        number stays taken and the audit trail keeps what it was.
-- task_comments          the discussion: author, body (with @username mentions), edited_at when its author changed it.
--                        Only its author edits a comment; a comment is never deleted.

CREATE TABLE tasks (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id     INT UNSIGNED NOT NULL,
  number         INT UNSIGNED NOT NULL,
  title          VARCHAR(200) NOT NULL,
  description    TEXT         NULL,
  task_type_id   INT UNSIGNED NOT NULL,
  status_id      INT UNSIGNED NOT NULL,
  priority_id    INT UNSIGNED NOT NULL,
  assignee_id    INT UNSIGNED NULL,
  reporter_id    INT UNSIGNED NOT NULL,
  due_date       DATE         NULL,
  parent_id      INT UNSIGNED NULL,
  deleted_at     DATETIME     NULL,
  deleted_by     INT UNSIGNED NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by     INT UNSIGNED NULL,
  updated_by     INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tasks_project_number (project_id, number),
  KEY ix_tasks_project (project_id, deleted_at, status_id),
  KEY ix_tasks_assignee (assignee_id, deleted_at),
  KEY ix_tasks_due (due_date),
  KEY ix_tasks_parent (parent_id),
  CONSTRAINT fk_tasks_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_tasks_type FOREIGN KEY (task_type_id) REFERENCES ref_task_type (id),
  CONSTRAINT fk_tasks_status FOREIGN KEY (status_id) REFERENCES ref_task_status (id),
  CONSTRAINT fk_tasks_priority FOREIGN KEY (priority_id) REFERENCES ref_task_priority (id),
  CONSTRAINT fk_tasks_assignee FOREIGN KEY (assignee_id) REFERENCES users (id),
  CONSTRAINT fk_tasks_reporter FOREIGN KEY (reporter_id) REFERENCES users (id),
  CONSTRAINT fk_tasks_parent FOREIGN KEY (parent_id) REFERENCES tasks (id),
  CONSTRAINT fk_tasks_deleted_by FOREIGN KEY (deleted_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Work items of a project; the key is the project prefix and number.';

CREATE TABLE task_comments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  task_id     INT UNSIGNED NOT NULL,
  author_id   INT UNSIGNED NOT NULL,
  body        TEXT         NOT NULL,
  edited_at   DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_task_comments_task (task_id, created_at),
  CONSTRAINT fk_task_comments_task FOREIGN KEY (task_id) REFERENCES tasks (id),
  CONSTRAINT fk_task_comments_author FOREIGN KEY (author_id) REFERENCES users (id),
  CONSTRAINT fk_task_comments_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_task_comments_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The discussion on a task, with @username mentions.';

-- DOWN
DROP TABLE task_comments;
DROP TABLE tasks;
