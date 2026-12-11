-- UP
-- Projects and what hangs off them (WP3): members, links, repos and the stack.
--
-- projects
--   client_id            NULL only on a Legacy stub (New Legacy Project needs only a name); the service requires it
--                        on every other project.
--   project_type_id, engagement_type_id   NULL only on a Legacy stub, as above.
--   status_id            the status; code reads its category (ref_project_status.category), never its name.
--   completed_at         set by the service when the status enters the completed category, cleared when it leaves
--                        it; the audit trail keeps the first completion.
--   task_prefix          2 to 6 capital letters, unique (NULL on a Legacy stub, which has no tasks); fixed once a task
--                        exists (task_counter > 0). task_counter: the last task number given (WP8 takes the next one
--                        under SELECT ... FOR UPDATE on this row).
--   logo_file            the logo's file name in storage/logos/ (a random name, 32 hex characters and .png);
--   logo_updated_at      its version (to the millisecond), carried in the logo's URL so a new logo shows at once.
--   deleted_at           soft delete (administrators): the row stays, every list leaves it out.
-- project_members        who works on it: one row per person and project, role lead or member (several leads allowed).
-- project_links          from one project to another: replaces, extends or migrated_from (never to itself).
-- project_repos          code repositories; at most one primary per project (the service keeps it so).
-- project_stack          the tech stack rows the project uses.

CREATE TABLE projects (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name               VARCHAR(150) NOT NULL,
  client_id          INT UNSIGNED NULL,
  project_type_id    INT UNSIGNED NULL,
  engagement_type_id INT UNSIGNED NULL,
  status_id          INT UNSIGNED NOT NULL,
  description        TEXT         NULL,
  start_date         DATE         NULL,
  end_date           DATE         NULL,
  completed_at       DATETIME     NULL,
  task_prefix        VARCHAR(6)   NULL,
  task_counter       INT UNSIGNED NOT NULL DEFAULT 0,
  logo_file          VARCHAR(64)  NULL,
  logo_updated_at    DATETIME(3)  NULL,
  deleted_at         DATETIME     NULL,
  deleted_by         INT UNSIGNED NULL,
  created_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by         INT UNSIGNED NULL,
  updated_by         INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_projects_task_prefix (task_prefix),
  KEY ix_projects_status (status_id, deleted_at),
  KEY ix_projects_client (client_id),
  KEY ix_projects_completed (completed_at),
  CONSTRAINT fk_projects_client FOREIGN KEY (client_id) REFERENCES clients (id),
  CONSTRAINT fk_projects_project_type FOREIGN KEY (project_type_id) REFERENCES ref_project_type (id),
  CONSTRAINT fk_projects_engagement_type FOREIGN KEY (engagement_type_id) REFERENCES ref_engagement_type (id),
  CONSTRAINT fk_projects_status FOREIGN KEY (status_id) REFERENCES ref_project_status (id),
  CONSTRAINT fk_projects_deleted_by FOREIGN KEY (deleted_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_projects_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='One deliverable, from planned to delivered.';

CREATE TABLE project_members (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id  INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  role        ENUM('lead','member') NOT NULL DEFAULT 'member',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by  INT UNSIGNED NULL,
  updated_by  INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_project_members (project_id, user_id),
  KEY ix_project_members_user (user_id, role),
  CONSTRAINT fk_project_members_project FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_project_members_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_project_members_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_project_members_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Who works on a project: lead or member.';

CREATE TABLE project_links (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  from_project_id  INT UNSIGNED NOT NULL,
  to_project_id    INT UNSIGNED NOT NULL,
  link_type        ENUM('replaces','extends','migrated_from') NOT NULL,
  notes            VARCHAR(500) NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED NULL,
  updated_by       INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_project_links (from_project_id, to_project_id, link_type),
  KEY ix_project_links_to (to_project_id),
  CONSTRAINT fk_project_links_from FOREIGN KEY (from_project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_project_links_to FOREIGN KEY (to_project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_project_links_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_project_links_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='How projects relate: replaces, extends, migrated from.';

CREATE TABLE project_repos (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id      INT UNSIGNED NOT NULL,
  url             VARCHAR(500) NOT NULL,
  provider        VARCHAR(30)  NOT NULL,
  label           VARCHAR(100) NOT NULL,
  default_branch  VARCHAR(100) NULL,
  is_primary      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by      INT UNSIGNED NULL,
  updated_by      INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_project_repos_project (project_id, is_primary),
  CONSTRAINT fk_project_repos_project FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_project_repos_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_project_repos_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Code repositories, several per project, one primary.';

CREATE TABLE project_stack (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id     INT UNSIGNED NOT NULL,
  tech_stack_id  INT UNSIGNED NOT NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by     INT UNSIGNED NULL,
  updated_by     INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_project_stack (project_id, tech_stack_id),
  CONSTRAINT fk_project_stack_project FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_project_stack_tech FOREIGN KEY (tech_stack_id) REFERENCES ref_tech_stack (id),
  CONSTRAINT fk_project_stack_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_project_stack_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The technologies a project uses.';

-- DOWN
DROP TABLE project_stack;
DROP TABLE project_repos;
DROP TABLE project_links;
DROP TABLE project_members;
DROP TABLE projects;
