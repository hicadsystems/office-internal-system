-- UP
-- Sprints (WP9): a project's sprints, their daily snapshots and what was carried over when one closed, and each task's
-- sprint and points.
--
-- sprints                one project's sprint: a name, a goal and whole-day dates (the end on or after the start).
--   status               a code enum: planned, active or closed. A project has at most one active sprint: Start locks
--                        the project's row (SELECT ... FOR UPDATE) before it looks, so two Starts at once never both
--                        succeed. A closed sprint takes no tasks and is never edited; only a planned one is deleted
--                        (its tasks go back to the backlog).
--   committed_tasks, committed_points   what the sprint held at Start, written once by Start. Kept on the sprint, not
--                        only in a snapshot, because a sprint started and completed on the same day has one snapshot
--                        row (one a day), which Complete then writes with the final numbers.
--   closed_at            when Complete closed it.
-- sprint_snapshots       one row a sprint and day: its open and done tasks and points. Start writes the day's row at
--                        once, the daily job sprints.snapshot one a day while the sprint is active (a second run the
--                        same day writes nothing), and Complete the final one. The burndown and a closed sprint's
--                        numbers read these rows, never the tasks, so a later change to a task never rewrites them.
-- sprint_carryovers      the tasks not done when a sprint closed, and where Complete sent each (to_sprint_id, or NULL
--                        for the backlog), with what the task was at that moment (its title, status and points), so the
--                        sprint report reads the same later.
-- sprint_done_tasks      the tasks done when a sprint closed, with their title, assignee and points at that moment:
--                        the sprint report's Done list, kept for the same reason.
-- tasks.sprint_id        the task's sprint (NULL: the backlog). A sprint holds only its own project's tasks; a subtask
--                        goes with its parent and takes no sprint (the service decides both).
-- tasks.estimate_points  optional, a whole number from 0 to 100 (the service checks it).

CREATE TABLE sprints (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id        INT UNSIGNED NOT NULL,
  name              VARCHAR(100) NOT NULL,
  goal              VARCHAR(500) NULL,
  start_date        DATE         NOT NULL,
  end_date          DATE         NOT NULL,
  status            ENUM('planned', 'active', 'closed') NOT NULL DEFAULT 'planned',
  committed_tasks   INT UNSIGNED NULL,
  committed_points  INT UNSIGNED NULL,
  closed_at         DATETIME     NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by        INT UNSIGNED NULL,
  updated_by        INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sprints_project_name (project_id, name),
  KEY ix_sprints_project_status (project_id, status, start_date),
  KEY ix_sprints_status (status),
  CONSTRAINT fk_sprints_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_sprints_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_sprints_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='A project''s sprints: planned, active (one a project) or closed.';

CREATE TABLE sprint_snapshots (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sprint_id      INT UNSIGNED NOT NULL,
  snapshot_date  DATE         NOT NULL,
  open_tasks     INT UNSIGNED NOT NULL DEFAULT 0,
  done_tasks     INT UNSIGNED NOT NULL DEFAULT 0,
  open_points    INT UNSIGNED NOT NULL DEFAULT 0,
  done_points    INT UNSIGNED NOT NULL DEFAULT 0,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by     INT UNSIGNED NULL,
  updated_by     INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sprint_snapshots_day (sprint_id, snapshot_date),
  CONSTRAINT fk_sprint_snapshots_sprint FOREIGN KEY (sprint_id) REFERENCES sprints (id) ON DELETE CASCADE,
  CONSTRAINT fk_sprint_snapshots_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_sprint_snapshots_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='One row a sprint and day: open and done tasks and points.';

CREATE TABLE sprint_carryovers (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sprint_id     INT UNSIGNED NOT NULL,
  task_id       INT UNSIGNED NOT NULL,
  to_sprint_id  INT UNSIGNED NULL,
  title         VARCHAR(200) NOT NULL,
  status_name   VARCHAR(100) NOT NULL,
  points        INT UNSIGNED NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by    INT UNSIGNED NULL,
  updated_by    INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sprint_carryovers (sprint_id, task_id),
  KEY ix_sprint_carryovers_task (task_id),
  KEY ix_sprint_carryovers_to (to_sprint_id),
  CONSTRAINT fk_sprint_carryovers_sprint FOREIGN KEY (sprint_id) REFERENCES sprints (id),
  CONSTRAINT fk_sprint_carryovers_task FOREIGN KEY (task_id) REFERENCES tasks (id),
  CONSTRAINT fk_sprint_carryovers_to FOREIGN KEY (to_sprint_id) REFERENCES sprints (id) ON DELETE SET NULL,
  CONSTRAINT fk_sprint_carryovers_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_sprint_carryovers_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Tasks not done when a sprint closed, and where each went.';

CREATE TABLE sprint_done_tasks (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sprint_id    INT UNSIGNED NOT NULL,
  task_id      INT UNSIGNED NOT NULL,
  title        VARCHAR(200) NOT NULL,
  assignee_id  INT UNSIGNED NULL,
  points       INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by   INT UNSIGNED NULL,
  updated_by   INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sprint_done_tasks (sprint_id, task_id),
  KEY ix_sprint_done_tasks_task (task_id),
  CONSTRAINT fk_sprint_done_tasks_sprint FOREIGN KEY (sprint_id) REFERENCES sprints (id),
  CONSTRAINT fk_sprint_done_tasks_task FOREIGN KEY (task_id) REFERENCES tasks (id),
  CONSTRAINT fk_sprint_done_tasks_assignee FOREIGN KEY (assignee_id) REFERENCES users (id),
  CONSTRAINT fk_sprint_done_tasks_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_sprint_done_tasks_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Tasks done when a sprint closed, as they were then.';

ALTER TABLE tasks
  ADD COLUMN sprint_id INT UNSIGNED NULL AFTER parent_id,
  ADD COLUMN estimate_points INT UNSIGNED NULL AFTER sprint_id,
  ADD KEY ix_tasks_sprint (sprint_id, deleted_at),
  ADD CONSTRAINT fk_tasks_sprint FOREIGN KEY (sprint_id) REFERENCES sprints (id);

-- DOWN
ALTER TABLE tasks DROP FOREIGN KEY fk_tasks_sprint;
ALTER TABLE tasks DROP KEY ix_tasks_sprint, DROP COLUMN estimate_points, DROP COLUMN sprint_id;
DROP TABLE sprint_done_tasks;
DROP TABLE sprint_carryovers;
DROP TABLE sprint_snapshots;
DROP TABLE sprints;
