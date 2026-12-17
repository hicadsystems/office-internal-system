-- The vault (WP6): the Developer role's grants and the vault's settings. Inserts only what is missing.
--
-- Every Developer opens the vault, adds a secret where they may and edits what they reach. The service decides which
-- secrets (src/modules/vault/vault.access.js): a lead reaches all of their project's secrets, a member its
-- non-production ones and production only through a grant, and a server's secrets reach administrators and the leads
-- of projects with an active environment on it. Wiping (vault.secrets delete), Company Secrets (vault.company) and
-- the Offboarding Report (vault.offboarding) are for administrators.
INSERT IGNORE INTO role_privileges (role_id, privilege_id)
SELECT r.id, p.id
  FROM roles r
  JOIN privileges p ON p.screen = 'vault.secrets' AND p.action IN ('view', 'add', 'edit')
 WHERE r.name = 'Developer';

-- Placeholder values until the owner sets them (CONVENTIONS.md, Open items).
INSERT IGNORE INTO settings (setting_key, value, description) VALUES
  ('vault.reauth_minutes', '15', 'Minutes a password or 2FA confirmation lasts before a reveal asks again.'),
  ('vault.reveals_per_hour', '30', 'Reveals one person may make in an hour; more are refused.'),
  ('vault.rotation_days', '180', 'Days after which a secret not rotated shows an amber warning.');
