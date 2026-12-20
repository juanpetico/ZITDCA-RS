CREATE TABLE `inicios_sesion` (
	`id` text PRIMARY KEY NOT NULL,
	`exito` integer NOT NULL,
	`ip` text,
	`user_agent` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `inicios_sesion_created_at_idx` ON `inicios_sesion` (`created_at`);--> statement-breakpoint
ALTER TABLE `sesiones` ADD `persistente` integer DEFAULT true NOT NULL;