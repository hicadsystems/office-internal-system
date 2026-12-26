-- Billing (WP11): the payment methods and the billing settings. No grant to the Developer role, on purpose: billing is the
-- Administrator's alone (CONVENTIONS.md, Sprints, time and billing), and full-access roles hold every privilege.
-- Inserts only what is missing.
-- TRANSFER is a system row: Record Payment offers it first.
INSERT IGNORE INTO ref_payment_method (code, name, color, sort_order, is_system) VALUES
  ('TRANSFER', 'Bank Transfer', 'brand', 10, 1),
  ('CHEQUE', 'Cheque', 'info', 20, 0),
  ('CASH', 'Cash', 'muted', 30, 0),
  ('POS', 'POS / Card', 'info', 40, 0);

-- Every value is a placeholder until the owner sets the real one on the Settings page. An empty default rate means there is
-- none: an entry with no rate stops Issue. The details are printed on invoices, one item a line ("Bank: ...").
INSERT IGNORE INTO settings (setting_key, value, description) VALUES
  ('billing.currency', 'NGN', 'The one currency of every invoice (a three-letter code).'),
  ('billing.tax_rate', '0', 'VAT in percent, applied to an invoice''s subtotal and rounded once.'),
  ('billing.payment_days', '30', 'Days from an invoice''s issue date to its due date.'),
  ('billing.invoice_prefix', 'INV', 'The start of every invoice number (INV-2026-0001).'),
  ('billing.default_rate', '', 'The hourly rate when no person, project or client rate applies; empty for none.'),
  ('billing.company_details', 'HICAD Systems Limited\naccounts@hicad.example', 'The company''s name (first line) and contact details on invoices.'),
  ('billing.payment_details', 'Bank: Example Bank Plc\nAccount Name: HICAD Systems Limited\nAccount Number: 0000000000', 'Printed under How to Pay on invoices, one item a line.');
