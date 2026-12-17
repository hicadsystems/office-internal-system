-- UP
-- The vault (WP6): secrets and the grants that open a production secret to a project's member.
--
-- secrets              one credential. Only the label, the template and the scope are plain. Everything else (the
--                      template's fields and the notes) is ONE JSON object, encrypted as one with AES-256-GCM by
--                      src/shared/crypto/aes-gcm.js under the key version in key_version.
--   scope_type         project, environment, server or company (a code enum). The scope's id is held in the one
--                      column that matches it (project_id, environment_id or server_id, each with its foreign key),
--                      and all three are NULL for a company secret. The CHECK keeps exactly that.
--   template           VPS, CPANEL, DATABASE or GENERIC: the templates live in code (vault.templates.js), never in
--                      a lookup table. A new template is a code change.
--   key_version        the master key's version that encrypted the payload (scripts/vault/rotate-key.js moves it on)
--   iv, auth_tag       12 and 16 bytes: the GCM nonce and tag
--   ciphertext         the encrypted payload
--   last_rotated_at    set when the secret is made, when an edit changes a password field, and by Mark Rotated
--   wiped_at           Delete wipes: key_version, iv, auth_tag and ciphertext become NULL and the row stays for
--                      the Audit Trail. A wiped secret is never opened again.
-- secret_grants        production access for one member: to one secret, or to every secret of one production
--                      environment (exactly one of the two). An optional last day (expires_on, inclusive), and
--                      Revoke ends it (revoked_at). Rows are never deleted: the trail and the offboarding report
--                      read them.
-- Nothing here is read for a rule except by src/modules/vault/vault.access.js.

CREATE TABLE secrets (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  scope_type       ENUM('project','environment','server','company') NOT NULL,
  project_id       INT UNSIGNED NULL,
  environment_id   INT UNSIGNED NULL,
  server_id        INT UNSIGNED NULL,
  template         ENUM('VPS','CPANEL','DATABASE','GENERIC') NOT NULL,
  label            VARCHAR(150) NOT NULL,
  key_version      INT UNSIGNED NULL,
  iv               VARBINARY(12) NULL,
  auth_tag         VARBINARY(16) NULL,
  ciphertext       MEDIUMBLOB NULL,
  last_rotated_at  DATETIME NOT NULL,
  wiped_at         DATETIME NULL,
  wiped_by         INT UNSIGNED NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED NULL,
  updated_by       INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_secrets_scope (scope_type, wiped_at),
  KEY ix_secrets_project (project_id),
  KEY ix_secrets_environment (environment_id),
  KEY ix_secrets_server (server_id),
  KEY ix_secrets_key_version (key_version),
  CONSTRAINT ck_secrets_scope CHECK (
       (scope_type = 'project'     AND project_id IS NOT NULL AND environment_id IS NULL AND server_id IS NULL)
    OR (scope_type = 'environment' AND environment_id IS NOT NULL AND project_id IS NULL AND server_id IS NULL)
    OR (scope_type = 'server'      AND server_id IS NOT NULL AND project_id IS NULL AND environment_id IS NULL)
    OR (scope_type = 'company'     AND project_id IS NULL AND environment_id IS NULL AND server_id IS NULL)
  ),
  CONSTRAINT fk_secrets_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_secrets_environment FOREIGN KEY (environment_id) REFERENCES environments (id),
  CONSTRAINT fk_secrets_server FOREIGN KEY (server_id) REFERENCES servers (id),
  CONSTRAINT fk_secrets_wiped_by FOREIGN KEY (wiped_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_secrets_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_secrets_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The vault: one encrypted payload per credential.';

CREATE TABLE secret_grants (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  secret_id        INT UNSIGNED NULL,
  environment_id   INT UNSIGNED NULL,
  user_id          INT UNSIGNED NOT NULL,
  granted_by       INT UNSIGNED NOT NULL,
  expires_on       DATE NULL,
  revoked_at       DATETIME NULL,
  revoked_by       INT UNSIGNED NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED NULL,
  updated_by       INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_secret_grants_user (user_id, revoked_at),
  KEY ix_secret_grants_secret (secret_id),
  KEY ix_secret_grants_environment (environment_id),
  CONSTRAINT ck_secret_grants_target CHECK ((secret_id IS NULL) <> (environment_id IS NULL)),
  CONSTRAINT fk_secret_grants_secret FOREIGN KEY (secret_id) REFERENCES secrets (id),
  CONSTRAINT fk_secret_grants_environment FOREIGN KEY (environment_id) REFERENCES environments (id),
  CONSTRAINT fk_secret_grants_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_secret_grants_granted_by FOREIGN KEY (granted_by) REFERENCES users (id),
  CONSTRAINT fk_secret_grants_revoked_by FOREIGN KEY (revoked_by) REFERENCES users (id),
  CONSTRAINT fk_secret_grants_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_secret_grants_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Production access for a member: one secret or one environment.';

-- DOWN
DROP TABLE secret_grants;
DROP TABLE secrets;
