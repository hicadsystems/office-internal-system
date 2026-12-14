-- UP
-- Hosting (WP4): domain names, the environments that use them, and the renewal reminders already sent.
--
-- domains                a domain name and when it expires.
--   auto_renew           the registrar renews it by itself (a reminder still goes out).
--   ssl_expiry_date      ONLY for a certificate renewed by hand; NULL when it renews itself (the screens say
--                        "Automatic").
-- domain_environments    which environments a domain serves (a domain may serve several).
-- reminders_sent         one row per item, due date and threshold, written by the daily job hosting.renewals when it
--                        e-mails a reminder, so a reminder is sent once (a second run the same day, or the next day,
--                        finds the row). A new due date (the item was renewed) is a new row.
--   item_key             'domain:<id>', 'ssl:<id>' or 'server:<id>': what the reminder was about;
--   domain_id, server_id the same item as a foreign key (one of them is set), so the row goes with its item.

CREATE TABLE domains (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name             VARCHAR(253) NOT NULL,
  registrar        VARCHAR(100) NOT NULL,
  expiry_date      DATE         NOT NULL,
  auto_renew       TINYINT(1)   NOT NULL DEFAULT 0,
  ssl_expiry_date  DATE         NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED NULL,
  updated_by       INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_domains_name (name),
  KEY ix_domains_expiry (expiry_date),
  KEY ix_domains_ssl_expiry (ssl_expiry_date),
  CONSTRAINT fk_domains_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_domains_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Domain names and hand-renewed SSL certificates.';

CREATE TABLE domain_environments (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  domain_id       INT UNSIGNED NOT NULL,
  environment_id  INT UNSIGNED NOT NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by      INT UNSIGNED NULL,
  updated_by      INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_domain_environments (domain_id, environment_id),
  KEY ix_domain_environments_environment (environment_id),
  CONSTRAINT fk_domain_environments_domain FOREIGN KEY (domain_id) REFERENCES domains (id) ON DELETE CASCADE,
  CONSTRAINT fk_domain_environments_environment FOREIGN KEY (environment_id) REFERENCES environments (id),
  CONSTRAINT fk_domain_environments_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_domain_environments_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The environments a domain serves.';

CREATE TABLE reminders_sent (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_key        VARCHAR(40)  NOT NULL,
  domain_id       INT UNSIGNED NULL,
  server_id       INT UNSIGNED NULL,
  due_date        DATE         NOT NULL,
  threshold_days  INT UNSIGNED NOT NULL,
  sent_on         DATE         NOT NULL,
  recipients      INT UNSIGNED NOT NULL DEFAULT 0,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by      INT UNSIGNED NULL,
  updated_by      INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reminders_sent (item_key, due_date, threshold_days),
  KEY ix_reminders_sent_on (sent_on),
  CONSTRAINT fk_reminders_sent_domain FOREIGN KEY (domain_id) REFERENCES domains (id) ON DELETE CASCADE,
  CONSTRAINT fk_reminders_sent_server FOREIGN KEY (server_id) REFERENCES servers (id) ON DELETE CASCADE,
  CONSTRAINT fk_reminders_sent_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_reminders_sent_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Renewal reminders sent: one per item, due date and threshold.';

-- DOWN
DROP TABLE reminders_sent;
DROP TABLE domain_environments;
DROP TABLE domains;
