-- Who made each change to a task (#67): the app, an agent, or another program, as the server
-- log names them.
ALTER TABLE `task_events` ADD `sender` text;