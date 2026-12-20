-- UP
-- Time tracking (WP10): the time people log against projects and tasks, and the one running timer a person may have.
--
-- time_entries           one piece of logged time: a person, a project, a task of that project or none, the day the
--                        work was done, the minutes and a note.
--   minutes              whole minutes, from 1 to 1,440 an entry; a person's day holds 1,440 in all (the service
--                        decides, under a lock on the person's row, so two saves at once never pass it). Time is never
--                        hours with decimals.
--   work_date            a whole day, never in the future (the company's day, system.time_zone). An entry older than
--                        the setting time.edit_days is added or changed only by an administrator.
--   billable             ticked by default; billing (WP11) takes only billable time.
--   invoice_id           left empty here: billing (WP11) sets it when the entry goes on an invoice and adds its foreign
--                        key. An entry with an invoice_id is never changed or deleted, by anyone.
-- time_timers            at most one row a person (unique user_id): the project, the optional task and note, and when it
--                        started (UTC). Only the start is kept: nothing runs on the server, the page counts from
--                        started_at, so the timer survives a reload or another device. Stop deletes the row and opens
--                        Log Time filled in; nothing is logged until the person saves.

CREATE TABLE time_entries (
  id          INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED      NOT NULL,
  project_id  INT UNSIGNED      NOT NULL,
  task_id     INT UNSIGNED      NULL,
  work_date   DATE              NOT NULL,
  minutes     SMALLINT UNSIGNED NOT NULL,
  note        VARCHAR(500)      NULL,
  billable    TINYINT(1)        NOT NULL DEFAULT 1,
  invoice_id  INT UNSIGNED      NULL,
  created_at  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED      NULL,
  updated_by  INT UNSIGNED      NULL,
  PRIMARY KEY (id),
  KEY ix_time_entries_user_date (user_id, work_date),
  KEY ix_time_entries_project_date (project_id, work_date),
  KEY ix_time_entries_task (task_id),
  KEY ix_time_entries_date (work_date),
  KEY ix_time_entries_invoice (invoice_id),
  CONSTRAINT fk_time_entries_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_time_entries_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_time_entries_task FOREIGN KEY (task_id) REFERENCES tasks (id),
  CONSTRAINT fk_time_entries_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_time_entries_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Time logged against projects and tasks, in whole minutes.';

CREATE TABLE time_timers (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  project_id  INT UNSIGNED NOT NULL,
  task_id     INT UNSIGNED NULL,
  note        VARCHAR(500) NULL,
  started_at  DATETIME     NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_time_timers_user (user_id),
  KEY ix_time_timers_project (project_id),
  KEY ix_time_timers_task (task_id),
  CONSTRAINT fk_time_timers_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_time_timers_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_time_timers_task FOREIGN KEY (task_id) REFERENCES tasks (id),
  CONSTRAINT fk_time_timers_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_time_timers_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The running timer: one a person, only its start is kept.';

-- DOWN
DROP TABLE time_timers;
DROP TABLE time_entries;
