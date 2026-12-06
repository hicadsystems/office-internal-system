-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- A demo administrator, username admin, password Admin123 (invented; it exists nowhere but development).
-- The first production administrator is made with `npm run admin:create`. WP1 adds lead1, dev1, dev2 and the
-- demo 2FA secrets.
INSERT IGNORE INTO users (username, full_name, email, password_hash, role_id, is_active, must_change_password, password_changed_at)
SELECT 'admin', 'Demo Administrator', 'admin@ois.example',
       '$2a$10$osPDnrSl3UahKXxXnPPh..ke1wx9ITYS/Qrp5kqnHeq7z6n8owb2m', r.id, 1, 0, NOW()
  FROM roles r
 WHERE r.name = 'Administrator';
