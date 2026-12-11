-- When something deleted (a note, a note entry) was deleted permanently, so the bell stops
-- offering to restore it.
ALTER TABLE `notifications` ADD `purged_at` text;