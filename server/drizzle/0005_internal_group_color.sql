-- The dashboard draws tasks without a group in gray, so the starting "Internal" group moves from
-- gray to orange, a colour that stays easy to tell apart from blue and teal, also for colour-blind
-- eyes. Only a group that still has its starting name and colour changes; any group's colour can
-- be changed back in Settings.
UPDATE `client_groups`
SET `color` = 'orange', `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE `name` = 'Internal' AND `color` = 'gray';
