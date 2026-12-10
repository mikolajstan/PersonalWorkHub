ALTER TABLE `clients` ADD `built_in` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `clients_built_in_group_idx` ON `clients` (`group_id`) WHERE "clients"."built_in" = 1;--> statement-breakpoint
-- Every group gets a built-in client, for work for the group itself, named like
-- "Netivo (internal)" (a group whose name already says internal keeps its name as it is).
--
-- First, a client already named exactly like its group, such as a "Netivo" client in the
-- Netivo group, becomes that group's built-in client, so it isn't doubled. It keeps its
-- projects, tasks and passport, and takes the built-in name.
UPDATE `clients`
SET
  `built_in` = 1,
  `name` = (
    SELECT CASE WHEN instr(lower(g.`name`), 'internal') > 0 THEN g.`name` ELSE g.`name` || ' (internal)' END
    FROM `client_groups` g
    WHERE g.`id` = `clients`.`group_id`
  ),
  `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE `id` IN (
  SELECT min(c.`id`)
  FROM `clients` c
  JOIN `client_groups` g ON g.`id` = c.`group_id`
  WHERE c.`deleted_at` IS NULL AND lower(trim(c.`name`)) = lower(g.`name`)
  GROUP BY g.`id`
);
--> statement-breakpoint
-- Then every other group gets a new one. A deleted group's built-in client is deleted with it,
-- at the same moment, so restoring the group restores it too.
INSERT INTO `clients` (`name`, `group_id`, `built_in`, `deleted_at`)
SELECT
  CASE WHEN instr(lower(g.`name`), 'internal') > 0 THEN g.`name` ELSE g.`name` || ' (internal)' END,
  g.`id`,
  1,
  g.`deleted_at`
FROM `client_groups` g
WHERE NOT EXISTS (SELECT 1 FROM `clients` c WHERE c.`group_id` = g.`id` AND c.`built_in` = 1)
ORDER BY g.`position`, g.`id`;
