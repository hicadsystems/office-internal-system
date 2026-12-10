-- UP
-- The ten recovery codes of an account's two-step sign-in, shown once when it enrols and kept here only as bcrypt
-- hashes (code_hash), never in clear. Each works once: used_at is set when it signs someone in. Enrolling again, or
-- an administrator's Reset 2FA, deletes the account's codes.
CREATE TABLE user_recovery_codes (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  code_hash   VARCHAR(255) NOT NULL,
  used_at     DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_user_recovery_codes_user (user_id, used_at),
  CONSTRAINT fk_user_recovery_codes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_recovery_codes_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_user_recovery_codes_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='2FA recovery codes (hashed, each works once).';

-- DOWN
DROP TABLE user_recovery_codes;
