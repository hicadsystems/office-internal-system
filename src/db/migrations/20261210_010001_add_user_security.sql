-- UP
-- Accounts and security (WP1): two-step sign-in (TOTP), the lockout after failed sign-ins, the profile photo and
-- the session's re-authentication stamp.
--   totp_*            the TOTP secret, encrypted by src/shared/crypto/aes-gcm.js (key version, 12-byte IV, 16-byte tag,
--                     ciphertext), never stored in clear. Set while enrolling; totp_enabled_at is set once the first
--                     code is confirmed. All NULL when the person has no 2FA (never enrolled, or an administrator reset it).
--   totp_last_step    the last 30-second time step a code was accepted for, so a code is never accepted twice.
--   failed_attempts   wrong passwords and wrong codes in a row; the account locks at auth.lockout_attempts.
--   locked_until      when a locked account opens again (NULL: not locked). An administrator can unlock it sooner.
--   photo_file        the profile photo's file name in storage/photos/ (a random name, 32 hex characters and .jpg);
--   photo_updated_at  its version (to the millisecond), carried in the photo's URL so a new photo shows at once.
ALTER TABLE users
  ADD COLUMN totp_key_version SMALLINT UNSIGNED NULL AFTER must_change_password,
  ADD COLUMN totp_iv          VARBINARY(12)     NULL AFTER totp_key_version,
  ADD COLUMN totp_tag         VARBINARY(16)     NULL AFTER totp_iv,
  ADD COLUMN totp_ciphertext  VARBINARY(255)    NULL AFTER totp_tag,
  ADD COLUMN totp_enabled_at  DATETIME          NULL AFTER totp_ciphertext,
  ADD COLUMN totp_last_step   BIGINT UNSIGNED   NULL AFTER totp_enabled_at,
  ADD COLUMN failed_attempts  SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER totp_last_step,
  ADD COLUMN locked_until     DATETIME          NULL AFTER failed_attempts,
  ADD COLUMN photo_file       VARCHAR(64)       NULL AFTER locked_until,
  ADD COLUMN photo_updated_at DATETIME(3)       NULL AFTER photo_file;

-- Re-authentication: POST /api/auth/confirm (password or 2FA code) stamps the session; the vault's reveal (WP6)
-- needs a stamp younger than vault.reauth_minutes.
ALTER TABLE user_sessions
  ADD COLUMN confirmed_at DATETIME NULL AFTER lock_reason;

-- DOWN
ALTER TABLE user_sessions DROP COLUMN confirmed_at;
ALTER TABLE users
  DROP COLUMN photo_updated_at,
  DROP COLUMN photo_file,
  DROP COLUMN locked_until,
  DROP COLUMN failed_attempts,
  DROP COLUMN totp_last_step,
  DROP COLUMN totp_enabled_at,
  DROP COLUMN totp_ciphertext,
  DROP COLUMN totp_tag,
  DROP COLUMN totp_iv,
  DROP COLUMN totp_key_version;
