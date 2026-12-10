-- Accounts and security (WP1): the sign-in settings, shown on the Settings page's Sign-in card. Placeholder values
-- until the owner sets the real ones. INSERT IGNORE, so a value someone has changed is never overwritten.
-- WP1 grants the Developer role nothing: the administration screens (admin.*) are the Administrator's.
INSERT IGNORE INTO settings (setting_key, value, description) VALUES
  ('auth.lockout_attempts', '5', 'Wrong passwords or codes in a row before the account locks.'),
  ('auth.lockout_minutes', '15', 'How long a locked account waits before it can try again.');
