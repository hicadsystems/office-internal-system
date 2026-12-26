-- UP
-- Billing (WP11): who an invoice is addressed to, the hourly rates with their history, the invoices with their lines and
-- payments, and the numbers they take. Administrators only: no billing privilege is granted to the Developer role.
--
-- Money is DECIMAL(14,2) here and whole minor units (integers) in JavaScript, never a float. Each line's amount is
-- rounded once, half up; the tax is the subtotal times the rate, rounded once; the total is their sum.
--
-- ref_payment_method   how a payment arrived (a Static Table).
-- billing_clients      a client's bill-to text (printed as written) and the address its invoices are e-mailed to.
-- billing_rates        an hourly rate from a day on, for a client, a project, or a person on a project (exactly one of
--                      client_id and project_id; user_id only with a project). A rate is in force until the next one of the
--                      same scope starts: its end is worked out, never stored. One rate a scope and day (the service).
-- invoices             draft, issued or void (a code enum). A draft has no number, dates or totals: they are worked out
--                      from its time and fixed lines. Issue writes the number, the dates, the currency, the tax rate, the
--                      totals and what is printed (bill-to, company and payment details), and nothing of it changes again.
--                      Paid, part paid and overdue are worked out from the payments and the due date, never stored.
-- invoice_lines        a draft's fixed lines; at Issue its time lines too (one a person, project and rate), frozen.
--                      A time line has minutes, person and project and no quantity; a fixed line a whole quantity.
-- invoice_payments     never more than the balance (the service, under a lock on the invoice). A wrong one is deleted with
--                      a reason, which the audit trail keeps.
-- invoice_sequences    the last number of each year, taken under SELECT ... FOR UPDATE. A number is never reused.
-- time_entries         invoice_id gets its foreign key (WP10 left it empty); invoice_line_id, written by Issue, says which
--                      frozen line the entry was billed on, so the invoice's appendix prints the rate it was billed at.

CREATE TABLE ref_payment_method (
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
  UNIQUE KEY uq_ref_payment_method_code (code),
  UNIQUE KEY uq_ref_payment_method_name (name),
  CONSTRAINT fk_ref_payment_method_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_ref_payment_method_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='How a payment arrived.';

CREATE TABLE billing_clients (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  client_id      INT UNSIGNED  NOT NULL,
  bill_to        VARCHAR(1000) NOT NULL,
  invoice_email  VARCHAR(150)  NOT NULL,
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by     INT UNSIGNED  NULL,
  updated_by     INT UNSIGNED  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_billing_clients_client (client_id),
  CONSTRAINT fk_billing_clients_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
  CONSTRAINT fk_billing_clients_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_billing_clients_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Who an invoice is addressed to and where it is e-mailed.';

CREATE TABLE billing_rates (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  client_id    INT UNSIGNED  NULL,
  project_id   INT UNSIGNED  NULL,
  user_id      INT UNSIGNED  NULL,
  hourly_rate  DECIMAL(14,2) NOT NULL,
  valid_from   DATE          NOT NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by   INT UNSIGNED  NULL,
  updated_by   INT UNSIGNED  NULL,
  PRIMARY KEY (id),
  KEY ix_billing_rates_client (client_id, valid_from),
  KEY ix_billing_rates_project (project_id, user_id, valid_from),
  KEY ix_billing_rates_user (user_id),
  CONSTRAINT ck_billing_rates_scope CHECK ((client_id IS NOT NULL AND project_id IS NULL AND user_id IS NULL) OR (client_id IS NULL AND project_id IS NOT NULL)),
  CONSTRAINT fk_billing_rates_client FOREIGN KEY (client_id) REFERENCES clients (id),
  CONSTRAINT fk_billing_rates_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_billing_rates_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_billing_rates_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_billing_rates_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Hourly rates from a day on: a client, a project, or a person on a project.';

CREATE TABLE invoices (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  number           VARCHAR(30)   NULL,
  client_id        INT UNSIGNED  NOT NULL,
  project_id       INT UNSIGNED  NULL,
  period_from      DATE          NOT NULL,
  period_to        DATE          NOT NULL,
  status           ENUM('draft','issued','void') NOT NULL DEFAULT 'draft',
  issue_date       DATE          NULL,
  due_date         DATE          NULL,
  currency         CHAR(3)       NULL,
  tax_rate         DECIMAL(5,2)  NULL,
  subtotal         DECIMAL(14,2) NULL,
  tax              DECIMAL(14,2) NULL,
  total            DECIMAL(14,2) NULL,
  bill_to          VARCHAR(1000) NULL,
  company_details  VARCHAR(500)  NULL,
  payment_details  VARCHAR(500)  NULL,
  void_reason      VARCHAR(500)  NULL,
  voided_on        DATE          NULL,
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by       INT UNSIGNED  NULL,
  updated_by       INT UNSIGNED  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoices_number (number),
  KEY ix_invoices_client (client_id),
  KEY ix_invoices_project (project_id),
  KEY ix_invoices_status_due (status, due_date),
  KEY ix_invoices_issue_date (issue_date),
  CONSTRAINT fk_invoices_client FOREIGN KEY (client_id) REFERENCES clients (id),
  CONSTRAINT fk_invoices_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_invoices_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_invoices_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Invoices: an issued one never changes, a void one keeps its number.';

CREATE TABLE invoice_lines (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  invoice_id   INT UNSIGNED  NOT NULL,
  sort_order   INT UNSIGNED  NOT NULL DEFAULT 0,
  kind         ENUM('time','fixed') NOT NULL,
  description  VARCHAR(500)  NOT NULL,
  quantity     INT UNSIGNED  NULL,
  minutes      INT UNSIGNED  NULL,
  unit_price   DECIMAL(14,2) NOT NULL,
  amount       DECIMAL(14,2) NOT NULL,
  user_id      INT UNSIGNED  NULL,
  project_id   INT UNSIGNED  NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by   INT UNSIGNED  NULL,
  updated_by   INT UNSIGNED  NULL,
  PRIMARY KEY (id),
  KEY ix_invoice_lines_invoice (invoice_id, sort_order),
  KEY ix_invoice_lines_user (user_id),
  KEY ix_invoice_lines_project (project_id),
  CONSTRAINT ck_invoice_lines_kind CHECK ((kind = 'time' AND minutes IS NOT NULL AND quantity IS NULL) OR (kind = 'fixed' AND quantity IS NOT NULL AND minutes IS NULL)),
  CONSTRAINT fk_invoice_lines_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id),
  CONSTRAINT fk_invoice_lines_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_invoice_lines_project FOREIGN KEY (project_id) REFERENCES projects (id),
  CONSTRAINT fk_invoice_lines_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_invoice_lines_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='What an invoice bills: time (a person, project and rate) and fixed lines.';

CREATE TABLE invoice_payments (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  invoice_id   INT UNSIGNED  NOT NULL,
  paid_on      DATE          NOT NULL,
  amount       DECIMAL(14,2) NOT NULL,
  method_id    INT UNSIGNED  NOT NULL,
  reference    VARCHAR(100)  NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by   INT UNSIGNED  NULL,
  updated_by   INT UNSIGNED  NULL,
  PRIMARY KEY (id),
  KEY ix_invoice_payments_invoice (invoice_id, paid_on),
  KEY ix_invoice_payments_date (paid_on),
  KEY ix_invoice_payments_method (method_id),
  CONSTRAINT fk_invoice_payments_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id),
  CONSTRAINT fk_invoice_payments_method FOREIGN KEY (method_id) REFERENCES ref_payment_method (id),
  CONSTRAINT fk_invoice_payments_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_invoice_payments_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Payments received on issued invoices.';

CREATE TABLE invoice_sequences (
  id           INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  year         SMALLINT UNSIGNED NOT NULL,
  last_number  INT UNSIGNED      NOT NULL DEFAULT 0,
  created_at   DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by   INT UNSIGNED      NULL,
  updated_by   INT UNSIGNED      NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoice_sequences_year (year),
  CONSTRAINT fk_invoice_sequences_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_invoice_sequences_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='The last invoice number given in each year.';

-- there was no invoice before this migration: a value here is a test's leftover and would stop the foreign key
UPDATE time_entries SET invoice_id = NULL WHERE invoice_id IS NOT NULL;

ALTER TABLE time_entries
  ADD COLUMN invoice_line_id INT UNSIGNED NULL AFTER invoice_id,
  ADD KEY ix_time_entries_invoice_line (invoice_line_id),
  ADD CONSTRAINT fk_time_entries_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id),
  ADD CONSTRAINT fk_time_entries_invoice_line FOREIGN KEY (invoice_line_id) REFERENCES invoice_lines (id);

-- DOWN
ALTER TABLE time_entries
  DROP FOREIGN KEY fk_time_entries_invoice_line,
  DROP FOREIGN KEY fk_time_entries_invoice;
ALTER TABLE time_entries
  DROP KEY ix_time_entries_invoice_line,
  DROP COLUMN invoice_line_id;
UPDATE time_entries SET invoice_id = NULL WHERE invoice_id IS NOT NULL;
DROP TABLE invoice_sequences;
DROP TABLE invoice_payments;
DROP TABLE invoice_lines;
DROP TABLE invoices;
DROP TABLE billing_rates;
DROP TABLE billing_clients;
DROP TABLE ref_payment_method;
