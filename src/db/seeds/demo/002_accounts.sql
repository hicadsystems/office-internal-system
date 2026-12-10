-- Demo data, development and tests only: the migrator never runs src/db/seeds/demo/ when NODE_ENV=production.
-- Accounts for the walkthroughs and for trying the app (every password and e-mail address is invented and exists
-- nowhere but development):
--   lead1      Lead1234      Developer (leads projects once WP3 is merged)
--   dev1       Dev12345      Developer
--   dev2       Dev23456      Developer
--   locked1    Locked123     Developer, locked for a day after too many wrong passwords
--   inactive1  Inactive123   Developer, deactivated
-- admin (Admin123) comes from 001_access.sql. Their fixed demo 2FA secrets are written by 002_accounts.js, which
-- encrypts them with this machine's vault key.
INSERT IGNORE INTO users (username, full_name, email, password_hash, role_id, is_active, must_change_password, password_changed_at)
SELECT v.username, v.full_name, v.email, v.password_hash, r.id, v.is_active, 0, NOW()
  FROM (
    SELECT 'lead1' AS username, 'Demo Lead' AS full_name, 'lead1@ois.example' AS email,
           '$2a$10$86KmiH/2Kt0nfjUCqoP17OnsbwraAAOxm.OhpspA8Jcyo6gyBjK.K' AS password_hash, 1 AS is_active
    UNION ALL SELECT 'dev1', 'Demo Developer One', 'dev1@ois.example',
           '$2a$10$BCyeF0RJ4H7hoP980.f8xOAYbas55HcN2DmR6.pn6ckmwW3S0qzxm', 1
    UNION ALL SELECT 'dev2', 'Demo Developer Two', 'dev2@ois.example',
           '$2a$10$cn7pwty5bWTU62SF86t6E.b8BYiWfHcrjhHO7hxZLyQC6G1I9NuT6', 1
    UNION ALL SELECT 'locked1', 'Demo Locked Account', 'locked1@ois.example',
           '$2a$10$9PCHH7sa47Myesapgz.xMeX9AH4fJIiqvo97BGickPsMErQl6sgrq', 1
    UNION ALL SELECT 'inactive1', 'Demo Inactive Account', 'inactive1@ois.example',
           '$2a$10$WJumzJPp5PZeeXxBbU.IKuaecnn7amKWOaP3/nDLFcv9jiXCCkCqu', 0
  ) v
  JOIN roles r ON r.name = 'Developer';

-- the locked account: locked for a day after five wrong passwords (only while it has not been unlocked)
UPDATE users SET failed_attempts = 0, locked_until = NOW() + INTERVAL 1 DAY
 WHERE username = 'locked1' AND locked_until IS NULL AND last_login_at IS NULL;
