-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Billing details, rates and an invoice in every state (every address, amount and reference is invented), the dates
-- counted back from the day the seed runs:
--   Greenfield Schools        paid        support, by cheque
--   Kano State Health Board   overdue     a milestone, nothing paid
--   Lagoon Logistics Ltd      void        billed for the wrong project
--   Lagoon Logistics Ltd      part paid   Fleet Tracker's time of about seven weeks ago (its own entries, below) and a retainer
--   Riverside Microfinance    issued      not yet due
--   Lagoon Logistics Ltd      draft       this month's Fleet Tracker: a fixed line, its time still to add
-- HICAD Systems (Internal) has no billing details and no rate, so Rates and Billing Details shows "Not set".
-- Details and rates insert only what is missing; the invoices are made only while there is none at all, so a rerun never
-- adds a second set.

INSERT IGNORE INTO billing_clients (client_id, bill_to, invoice_email)
SELECT c.id, v.bill_to, v.email FROM (
  SELECT 'Lagoon Logistics Ltd' AS client, 'Lagoon Logistics Ltd\nAttn: Accounts Payable\n14 Wharf Road, Apapa, Lagos' AS bill_to, 'accounts@lagoon.example' AS email
  UNION ALL SELECT 'Kano State Health Board', 'Kano State Health Board\nDirectorate of Planning\nPMB 3012, Kano', 'planning@khb.example'
  UNION ALL SELECT 'Riverside Microfinance', 'Riverside Microfinance Bank\n2 Marina, Lagos Island', 'ap@riverside.example'
  UNION ALL SELECT 'Greenfield Schools', 'Greenfield Schools\nThe Bursar, 7 College Road, Ibadan', 'bursar@greenfield.example'
) v JOIN clients c ON c.name = v.client;

-- the clients' rates, with one that has ended; Fleet Tracker's own, and dev1's on it
INSERT INTO billing_rates (client_id, hourly_rate, valid_from)
SELECT c.id, v.rate, DATE_SUB(CURRENT_DATE, INTERVAL v.ago DAY) FROM (
  SELECT 'Lagoon Logistics Ltd' AS client, 22000.00 AS rate, 700 AS ago
  UNION ALL SELECT 'Lagoon Logistics Ltd', 25000.00, 340
  UNION ALL SELECT 'Kano State Health Board', 20000.00, 340
  UNION ALL SELECT 'Riverside Microfinance', 30000.00, 340
  UNION ALL SELECT 'Greenfield Schools', 18000.00, 340
) v JOIN clients c ON c.name = v.client
WHERE NOT EXISTS (SELECT 1 FROM billing_rates r WHERE r.client_id = c.id AND r.hourly_rate = v.rate);

INSERT INTO billing_rates (project_id, user_id, hourly_rate, valid_from)
SELECT p.id, u.id, v.rate, DATE_SUB(CURRENT_DATE, INTERVAL 200 DAY) FROM (
  SELECT 'FLT' AS prefix, NULL AS who, 28000.00 AS rate
  UNION ALL SELECT 'FLT', 'dev1', 32000.00
) v JOIN projects p ON p.task_prefix = v.prefix LEFT JOIN users u ON u.username = v.who
WHERE NOT EXISTS (SELECT 1 FROM billing_rates r WHERE r.project_id = p.id AND r.user_id <=> u.id);

-- ---- the invoices, only while there is none
SET @make := (SELECT COUNT(*) = 0 FROM invoices);
SET @by := (SELECT id FROM users WHERE username = 'admin');
SET @company := 'HICAD Systems Limited\naccounts@hicad.example';
SET @pay := 'Bank: Example Bank Plc\nAccount Name: HICAD Systems Limited\nAccount Number: 0000000000';

INSERT INTO invoices (number, client_id, project_id, period_from, period_to, status, issue_date, due_date, currency, tax_rate, subtotal, tax, total, bill_to, company_details, payment_details, void_reason, voided_on, created_by)
SELECT CONCAT('INV-', YEAR(v.issued), '-', LPAD(ROW_NUMBER() OVER (PARTITION BY YEAR(v.issued) ORDER BY v.issued), 4, '0')),
       c.id, p.id, DATE_SUB(v.issued, INTERVAL 30 DAY), DATE_SUB(v.issued, INTERVAL 1 DAY), v.status, v.issued, DATE_ADD(v.issued, INTERVAL 30 DAY),
       'NGN', 0, v.total, 0, v.total, b.bill_to, @company, @pay, v.reason, CASE WHEN v.status = 'void' THEN DATE_ADD(v.issued, INTERVAL 1 DAY) END, @by
  FROM (
    SELECT 'Greenfield Schools' AS client, 'GFR' AS prefix, 'issued' AS status, DATE_SUB(CURRENT_DATE, INTERVAL 75 DAY) AS issued, 1050000.00 AS total, NULL AS reason
    UNION ALL SELECT 'Kano State Health Board', 'KHB', 'issued', DATE_SUB(CURRENT_DATE, INTERVAL 45 DAY), 4500000.00, NULL
    UNION ALL SELECT 'Lagoon Logistics Ltd', 'LSP', 'void', DATE_SUB(CURRENT_DATE, INTERVAL 40 DAY), 800000.00, 'Billed the wrong project; a new invoice was issued.'
    UNION ALL SELECT 'Lagoon Logistics Ltd', 'FLT', 'issued', DATE_SUB(CURRENT_DATE, INTERVAL 20 DAY), 1712000.00, NULL
    UNION ALL SELECT 'Riverside Microfinance', 'RLA', 'issued', DATE_SUB(CURRENT_DATE, INTERVAL 6 DAY), 800000.00, NULL
  ) v
  JOIN clients c ON c.name = v.client
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN billing_clients b ON b.client_id = c.id
 WHERE @make = 1;

INSERT INTO invoices (client_id, project_id, period_from, period_to, status, created_by)
SELECT p.client_id, p.id, DATE_SUB(CURRENT_DATE, INTERVAL 30 DAY), CURRENT_DATE, 'draft', @by
  FROM projects p WHERE p.task_prefix = 'FLT' AND @make = 1;

INSERT INTO invoice_lines (invoice_id, sort_order, kind, description, quantity, minutes, unit_price, amount, user_id, project_id, created_by)
SELECT i.id, v.sort_order, v.kind, v.description, v.quantity, v.minutes, v.unit_price, v.amount, u.id, CASE WHEN v.kind = 'time' THEN p.id END, @by
  FROM (
    SELECT 'GFR' AS prefix, 'issued' AS status, 1 AS sort_order, 'fixed' AS kind, 'Greenfield Results: support, one quarter' AS description, 3 AS quantity, NULL AS minutes, 350000.00 AS unit_price, 1050000.00 AS amount, NULL AS who
    UNION ALL SELECT 'KHB', 'issued', 1, 'fixed', 'Health Board Website: milestone 2 of 4 (design approved)', 1, NULL, 4500000.00, 4500000.00, NULL
    UNION ALL SELECT 'LSP', 'void', 1, 'fixed', 'Lagoon Staff Portal: discovery', 1, NULL, 800000.00, 800000.00, NULL
    UNION ALL SELECT 'FLT', 'issued', 1, 'time', 'Fleet Tracker: Demo Developer One, 4h 00m', NULL, 240, 32000.00, 128000.00, 'dev1'
    UNION ALL SELECT 'FLT', 'issued', 2, 'time', 'Fleet Tracker: Demo Lead, 3h 00m', NULL, 180, 28000.00, 84000.00, 'lead1'
    UNION ALL SELECT 'FLT', 'issued', 3, 'fixed', 'Retainer, one month', 1, NULL, 1500000.00, 1500000.00, NULL
    UNION ALL SELECT 'RLA', 'issued', 1, 'fixed', 'Riverside Loans App: discovery', 1, NULL, 800000.00, 800000.00, NULL
    UNION ALL SELECT 'FLT', 'draft', 1, 'fixed', 'Hosting, one month (vps-lagos-01)', 1, NULL, 45000.00, 45000.00, NULL
  ) v
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN invoices i ON i.project_id = p.id AND i.status = v.status
  LEFT JOIN users u ON u.username = v.who
 WHERE @make = 1;

-- the time on the part-paid invoice: its own entries, about seven weeks ago
INSERT INTO time_entries (user_id, project_id, task_id, work_date, minutes, note, billable, invoice_id, invoice_line_id, created_by, updated_by)
SELECT u.id, p.id, t.id, DATE_SUB(CURRENT_DATE, INTERVAL v.ago DAY), v.minutes, v.note, 1, i.id, l.id, u.id, u.id
  FROM (
    SELECT 'dev1' AS who, 1 AS task_n, 48 AS ago, 150 AS minutes, 'Trip totals fix' AS note
    UNION ALL SELECT 'dev1', NULL, 47, 90, 'Tests for the trip totals'
    UNION ALL SELECT 'lead1', NULL, 47, 180, 'Release review with the client'
  ) v
  JOIN users u ON u.username = v.who
  JOIN projects p ON p.task_prefix = 'FLT'
  JOIN invoices i ON i.project_id = p.id AND i.status = 'issued'
  JOIN invoice_lines l ON l.invoice_id = i.id AND l.user_id = u.id
  LEFT JOIN tasks t ON t.project_id = p.id AND t.number = v.task_n
 WHERE @make = 1;

INSERT INTO invoice_payments (invoice_id, paid_on, amount, method_id, reference, created_by)
SELECT i.id, DATE_SUB(CURRENT_DATE, INTERVAL v.ago DAY), v.amount, m.id, v.reference, @by
  FROM (
    SELECT 'GFR' AS prefix, 55 AS ago, 1050000.00 AS amount, 'CHEQUE' AS method, 'CHQ 004512' AS reference
    UNION ALL SELECT 'FLT', 0, 1000000.00, 'TRANSFER', 'LAG-TRF-88213'
  ) v
  JOIN projects p ON p.task_prefix = v.prefix
  JOIN invoices i ON i.project_id = p.id AND i.status = 'issued'
  JOIN ref_payment_method m ON m.code = v.method
 WHERE @make = 1;

-- the last number of each year, as Issue keeps it
INSERT INTO invoice_sequences (year, last_number)
SELECT YEAR(issue_date), COUNT(*) FROM invoices WHERE number IS NOT NULL AND @make = 1 GROUP BY YEAR(issue_date);

-- each invoice's history is read from the audit trail: the rows the app would have written
INSERT INTO audit_trail (created_at, user_id, username, action, table_name, record_id, changes)
SELECT TIMESTAMP(COALESCE(DATE_SUB(i.issue_date, INTERVAL 1 DAY), CURRENT_DATE), '09:20:00'), @by, 'admin', 'INSERT', 'invoices', i.id,
       JSON_ARRAY(JSON_OBJECT('field', 'period_from', 'from', NULL, 'to', DATE_FORMAT(i.period_from, '%Y-%m-%d')), JSON_OBJECT('field', 'period_to', 'from', NULL, 'to', DATE_FORMAT(i.period_to, '%Y-%m-%d')))
  FROM invoices i WHERE @make = 1;
INSERT INTO audit_trail (created_at, user_id, username, action, table_name, record_id, changes)
SELECT TIMESTAMP(i.issue_date, '09:30:00'), @by, 'admin', 'ISSUE', 'invoices', i.id,
       JSON_ARRAY(JSON_OBJECT('field', 'number', 'from', NULL, 'to', i.number), JSON_OBJECT('field', 'due_date', 'from', NULL, 'to', DATE_FORMAT(i.due_date, '%Y-%m-%d')))
  FROM invoices i WHERE i.number IS NOT NULL AND @make = 1;
INSERT INTO audit_trail (created_at, user_id, username, action, table_name, record_id, changes)
SELECT TIMESTAMP(i.issue_date, '09:35:00'), @by, 'admin', 'EMAIL', 'invoices', i.id,
       JSON_ARRAY(JSON_OBJECT('field', 'sent_to', 'from', NULL, 'to', b.invoice_email))
  FROM invoices i JOIN billing_clients b ON b.client_id = i.client_id WHERE i.number IS NOT NULL AND @make = 1;
INSERT INTO audit_trail (created_at, user_id, username, action, table_name, record_id, changes)
SELECT TIMESTAMP(i.voided_on, '08:55:00'), @by, 'admin', 'VOID', 'invoices', i.id,
       JSON_ARRAY(JSON_OBJECT('field', 'reason', 'from', NULL, 'to', i.void_reason))
  FROM invoices i WHERE i.status = 'void' AND @make = 1;
INSERT INTO audit_trail (created_at, user_id, username, action, table_name, record_id, changes)
SELECT TIMESTAMP(y.paid_on, '00:05:00'), @by, 'admin', 'INSERT', 'invoice_payments', CONCAT(y.invoice_id, '/', y.id),
       JSON_ARRAY(JSON_OBJECT('field', 'amount', 'from', NULL, 'to', CONCAT('NGN ', FORMAT(y.amount, 2))), JSON_OBJECT('field', 'method', 'from', NULL, 'to', m.name), JSON_OBJECT('field', 'reference', 'from', NULL, 'to', y.reference))
  FROM invoice_payments y JOIN ref_payment_method m ON m.id = y.method_id WHERE @make = 1;
