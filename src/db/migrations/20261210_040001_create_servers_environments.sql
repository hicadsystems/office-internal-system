-- UP
-- Hosting (WP4): the servers projects share, each project's environments and their deployment history.
--
-- servers                a VPS or hosting account. Its credentials live once, in the vault, scoped to the server (WP6);
--                        nothing here holds a password.
--   address              the IP or the panel URL, as typed.
--   renewal_date         when it renews (NULL when unknown); the daily job hosting.renewals reminds 30 and 7 days before.
-- environments           one row per environment of a project. Type, lifecycle and last deployment are three things:
--   environment_type_id  live or staging (ref_environment_type; the vault reads its is_production);
--   lifecycle            active or decommissioned (a code enum);
--                        the last deployment is the newest deployments row (read, never stored).
--   server_id            where it runs; a server named by an environment is never deleted (the service refuses).
-- deployments            the deployment history: APPEND-ONLY. The service has no update or delete; a mistake is put
--                        right by logging another row. deployed_by is the person signed in when it was logged.

CREATE TABLE servers (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  provider      VARCHAR(100) NOT NULL,
  address       VARCHAR(255) NOT NULL,
  os            VARCHAR(100) NULL,
  renewal_date  DATE         NULL,
  notes         TEXT         NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by    INT UNSIGNED NULL,
  updated_by    INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_servers_name (name),
  KEY ix_servers_renewal (renewal_date),
  CONSTRAINT fk_servers_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_servers_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='VPSs and hosting accounts that projects share.';

CREATE TABLE environments (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id           INT UNSIGNED NOT NULL,
  environment_type_id  INT UNSIGNED NOT NULL,
  url                  VARCHAR(500) NOT NULL,
  server_id            INT UNSIGNED NOT NULL,
  lifecycle            ENUM('active','decommissioned') NOT NULL DEFAULT 'active',
  notes                TEXT         NULL,
  created_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by           INT UNSIGNED NULL,
  updated_by           INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_environments_project (project_id, lifecycle),
  KEY ix_environments_server (server_id, lifecycle),
  KEY ix_environments_url (url(191)),
  CONSTRAINT fk_environments_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_environments_type FOREIGN KEY (environment_type_id) REFERENCES ref_environment_type (id),
  CONSTRAINT fk_environments_server FOREIGN KEY (server_id) REFERENCES servers (id),
  CONSTRAINT fk_environments_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_environments_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='One row per environment of a project.';

CREATE TABLE deployments (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  environment_id        INT UNSIGNED NOT NULL,
  version               VARCHAR(150) NOT NULL,
  deployed_at           DATETIME     NOT NULL,
  deployed_by           INT UNSIGNED NOT NULL,
  deployment_status_id  INT UNSIGNED NOT NULL,
  notes                 TEXT         NULL,
  created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by            INT UNSIGNED NULL,
  updated_by            INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_deployments_environment (environment_id, deployed_at),
  KEY ix_deployments_deployed_at (deployed_at),
  CONSTRAINT fk_deployments_environment FOREIGN KEY (environment_id) REFERENCES environments (id),
  CONSTRAINT fk_deployments_deployed_by FOREIGN KEY (deployed_by) REFERENCES users (id),
  CONSTRAINT fk_deployments_status FOREIGN KEY (deployment_status_id) REFERENCES ref_deployment_status (id),
  CONSTRAINT fk_deployments_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_deployments_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Append-only deployment history of each environment.';

-- DOWN
DROP TABLE deployments;
DROP TABLE environments;
DROP TABLE servers;
