-- Tags get an order of their own, set by dragging in Settings. They start in the order they had,
-- by name whatever the letter case.
ALTER TABLE `tags` ADD `position` real DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `tags` SET `position` = (
  SELECT count(*) FROM `tags` AS `other`
  WHERE lower(`other`.`name`) < lower(`tags`.`name`)
    OR (lower(`other`.`name`) = lower(`tags`.`name`) AND `other`.`id` <= `tags`.`id`)
);
