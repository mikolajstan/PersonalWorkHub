-- The terminal (a shell in the app that starts claude) gets an on/off switch in Settings, on at first.
ALTER TABLE `settings` ADD `terminal_enabled` integer DEFAULT true NOT NULL;