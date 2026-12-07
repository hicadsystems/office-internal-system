-- UP
-- The daily jobs (src/shared/jobs): one row per job and day, so a second cron run the same day does nothing.
-- status: running (claimed), done, or failed (the next run tries again). note never holds a secret.
CREATE TABLE job_runs (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  job_name    VARCHAR(80)  NOT NULL,
  run_date    DATE         NOT NULL,
  status      ENUM('running','done','failed') NOT NULL,
  note        VARCHAR(255) NULL,
  started_at  DATETIME     NOT NULL,
  finished_at DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_job_runs_job_date (job_name, run_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='One row per daily job and day.';

-- DOWN
DROP TABLE job_runs;
