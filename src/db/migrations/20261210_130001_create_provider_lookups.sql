-- UP
-- Three lists that were typed by hand or written in the code become lookup tables, each a Static Table like the others
-- (src/modules/tables/tables.config.js), and the records that named a value now point at its row.
--
-- ref_repo_provider     where a repository is hosted (project_repos.provider_id; was the text column provider).
-- ref_server_provider   who a server is rented from (servers.provider_id; was provider).
-- ref_registrar         who a domain is registered with (domains.registrar_id; was registrar).
--
-- Nothing typed is lost: every value in use becomes a row (two spellings that differ only in letter case become one),
-- with a code made from its name (KEPT_<id> where a name gives none, or one already taken). The seed
-- 011_providers.sql then adds the usual values that are missing.

CREATE TABLE ref_repo_provider (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(30)  NOT NULL,
  name        VARCHAR(100) NOT NULL,
  color       VARCHAR(20)  NOT NULL DEFAULT 'brand',
  sort_order  INT UNSIGNED NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  is_system   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ref_repo_provider_code (code),
  UNIQUE KEY uq_ref_repo_provider_name (name),
  CONSTRAINT fk_ref_repo_provider_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_ref_repo_provider_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Where a code repository is hosted.';

CREATE TABLE ref_server_provider (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(30)  NOT NULL,
  name        VARCHAR(100) NOT NULL,
  color       VARCHAR(20)  NOT NULL DEFAULT 'brand',
  sort_order  INT UNSIGNED NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  is_system   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ref_server_provider_code (code),
  UNIQUE KEY uq_ref_server_provider_name (name),
  CONSTRAINT fk_ref_server_provider_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_ref_server_provider_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Who a server or hosting account is rented from.';

CREATE TABLE ref_registrar (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(30)  NOT NULL,
  name        VARCHAR(100) NOT NULL,
  color       VARCHAR(20)  NOT NULL DEFAULT 'brand',
  sort_order  INT UNSIGNED NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  is_system   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ref_registrar_code (code),
  UNIQUE KEY uq_ref_registrar_name (name),
  CONSTRAINT fk_ref_registrar_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_ref_registrar_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Who a domain name is registered with.';

INSERT INTO ref_repo_provider (code, name, color, sort_order)
SELECT CONCAT('KEPT_', MIN(id)), MIN(provider), 'brand', 10 FROM project_repos GROUP BY provider;
UPDATE IGNORE ref_repo_provider SET code = LEFT(TRIM(BOTH '_' FROM REGEXP_REPLACE(UPPER(name), '[^A-Z0-9]+', '_')), 30)
 WHERE TRIM(BOTH '_' FROM REGEXP_REPLACE(UPPER(name), '[^A-Z0-9]+', '_')) <> '';
ALTER TABLE project_repos ADD COLUMN provider_id INT UNSIGNED NULL AFTER provider;
UPDATE project_repos x JOIN ref_repo_provider r ON r.name = x.provider SET x.provider_id = r.id, x.updated_at = x.updated_at;
ALTER TABLE project_repos
  MODIFY COLUMN provider_id INT UNSIGNED NOT NULL,
  ADD CONSTRAINT fk_project_repos_provider FOREIGN KEY (provider_id) REFERENCES ref_repo_provider (id),
  DROP COLUMN provider;

INSERT INTO ref_server_provider (code, name, color, sort_order)
SELECT CONCAT('KEPT_', MIN(id)), MIN(provider), 'brand', 10 FROM servers GROUP BY provider;
UPDATE IGNORE ref_server_provider SET code = LEFT(TRIM(BOTH '_' FROM REGEXP_REPLACE(UPPER(name), '[^A-Z0-9]+', '_')), 30)
 WHERE TRIM(BOTH '_' FROM REGEXP_REPLACE(UPPER(name), '[^A-Z0-9]+', '_')) <> '';
ALTER TABLE servers ADD COLUMN provider_id INT UNSIGNED NULL AFTER provider;
UPDATE servers x JOIN ref_server_provider r ON r.name = x.provider SET x.provider_id = r.id, x.updated_at = x.updated_at;
ALTER TABLE servers
  MODIFY COLUMN provider_id INT UNSIGNED NOT NULL,
  ADD CONSTRAINT fk_servers_provider FOREIGN KEY (provider_id) REFERENCES ref_server_provider (id),
  DROP COLUMN provider;

INSERT INTO ref_registrar (code, name, color, sort_order)
SELECT CONCAT('KEPT_', MIN(id)), MIN(registrar), 'brand', 10 FROM domains GROUP BY registrar;
UPDATE IGNORE ref_registrar SET code = LEFT(TRIM(BOTH '_' FROM REGEXP_REPLACE(UPPER(name), '[^A-Z0-9]+', '_')), 30)
 WHERE TRIM(BOTH '_' FROM REGEXP_REPLACE(UPPER(name), '[^A-Z0-9]+', '_')) <> '';
ALTER TABLE domains ADD COLUMN registrar_id INT UNSIGNED NULL AFTER registrar;
UPDATE domains x JOIN ref_registrar r ON r.name = x.registrar SET x.registrar_id = r.id, x.updated_at = x.updated_at;
ALTER TABLE domains
  MODIFY COLUMN registrar_id INT UNSIGNED NOT NULL,
  ADD CONSTRAINT fk_domains_registrar FOREIGN KEY (registrar_id) REFERENCES ref_registrar (id),
  DROP COLUMN registrar;

-- DOWN
ALTER TABLE domains ADD COLUMN registrar VARCHAR(100) NULL AFTER registrar_id;
UPDATE domains x JOIN ref_registrar r ON r.id = x.registrar_id SET x.registrar = LEFT(r.name, 100), x.updated_at = x.updated_at;
ALTER TABLE domains DROP FOREIGN KEY fk_domains_registrar;
ALTER TABLE domains DROP COLUMN registrar_id, MODIFY COLUMN registrar VARCHAR(100) NOT NULL;
ALTER TABLE servers ADD COLUMN provider VARCHAR(100) NULL AFTER provider_id;
UPDATE servers x JOIN ref_server_provider r ON r.id = x.provider_id SET x.provider = LEFT(r.name, 100), x.updated_at = x.updated_at;
ALTER TABLE servers DROP FOREIGN KEY fk_servers_provider;
ALTER TABLE servers DROP COLUMN provider_id, MODIFY COLUMN provider VARCHAR(100) NOT NULL;
ALTER TABLE project_repos ADD COLUMN provider VARCHAR(30) NULL AFTER provider_id;
UPDATE project_repos x JOIN ref_repo_provider r ON r.id = x.provider_id SET x.provider = LEFT(r.name, 30), x.updated_at = x.updated_at;
ALTER TABLE project_repos DROP FOREIGN KEY fk_project_repos_provider;
ALTER TABLE project_repos DROP COLUMN provider_id, MODIFY COLUMN provider VARCHAR(30) NOT NULL;
DROP TABLE ref_registrar;
DROP TABLE ref_server_provider;
DROP TABLE ref_repo_provider;
