-- UP
-- Vault operations (WP7): the restore drill's history and the key custodians. Names, dates and results only: never a
-- secret, a password or a key.
--
-- restore_drills       one restore drill (docs/runbooks/restore-drill.md): an encrypted backup and the vault key put
--                      back on a clean machine, the canary secret read. Recorded from Vault > Restore Drill and Keys.
--   drilled_on         the day it was done (the company's day; never in the future)
--   done_by            the administrator who did it
--   result             passed (the canary read correctly), partial (it needed a fix, then passed) or failed
--   notes              what was restored, how long it took, what to correct in the runbook. Never a password or a key.
--   The newest drilled_on is "the last drill": the page, the daily reminder (vault.drill_days) and the Dashboard
--   (WP12) read it. Rows are never changed or deleted.
-- key_custodians       the two administrators who each hold an offline copy of the vault key (docs/runbooks/
--                      key-custody.md). One row per copy (A or B). Named by the owner with
--                      scripts/vault/custodian.js; a check of a copy is recorded from the page.
--   holds_since        the day the custodian took the copy
--   last_checked_on    the day the custodian last confirmed the copy is there and readable (NULL: never checked)

CREATE TABLE restore_drills (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  drilled_on       DATE NOT NULL,
  done_by          INT UNSIGNED NOT NULL,
  result           ENUM('passed','partial','failed') NOT NULL,
  notes            VARCHAR(2000) NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED NULL,
  updated_by       INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_restore_drills_on (drilled_on),
  CONSTRAINT fk_restore_drills_done_by FOREIGN KEY (done_by) REFERENCES users (id),
  CONSTRAINT fk_restore_drills_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_restore_drills_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The restore drill history: names, dates and results, never a secret.';

CREATE TABLE key_custodians (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  copy_code        CHAR(1) NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  holds_since      DATE NOT NULL,
  last_checked_on  DATE NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED NULL,
  updated_by       INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_key_custodians_copy (copy_code),
  CONSTRAINT ck_key_custodians_copy CHECK (copy_code IN ('A','B')),
  CONSTRAINT fk_key_custodians_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_key_custodians_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_key_custodians_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Who holds the two offline copies of the vault key: names and dates only.';

-- DOWN
DROP TABLE key_custodians;
DROP TABLE restore_drills;
