-- UP
-- The audit trail: who did what, when, to which record, and what changed. Written only by
-- src/shared/audit.js, inside the transaction of the write it records, so a row exists only for a change that
-- was saved. Append-only: nothing updates or deletes a row (enforced in code on shared hosting).
-- action is checked in code (audit.ACTIONS): the row events, sign in, sign out, lock, unlock, and the vault's
-- REVEAL, GRANT, REVOKE, WIPE and ROTATE. changes holds [{ "field", "from", "to" }]; passwords, codes, tokens and
-- every secret are dropped before a row is written.
CREATE TABLE audit_trail (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  user_id     INT UNSIGNED NULL,
  username    VARCHAR(50)  NOT NULL,
  action      VARCHAR(20)  NOT NULL,
  table_name  VARCHAR(64)  NULL,
  record_id   VARCHAR(100) NULL,
  changes     JSON         NULL,
  ip_address  VARCHAR(45)  NULL,
  user_agent  VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY idx_audit_created (created_at),
  KEY idx_audit_user (user_id, created_at),
  KEY idx_audit_username (username, created_at),
  KEY idx_audit_action (action, created_at),
  KEY idx_audit_record (table_name, record_id),
  CONSTRAINT fk_audit_trail_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Every saved change and every session event. Append-only.';

-- DOWN
DROP TABLE audit_trail;
