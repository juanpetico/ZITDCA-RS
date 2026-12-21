CREATE TABLE `informes` (
	`id` text PRIMARY KEY NOT NULL,
	`tipo` text NOT NULL,
	`cliente_id` text NOT NULL,
	`orden_id` text,
	`opciones` text NOT NULL,
	`token_hash` text NOT NULL,
	`expira_at` text NOT NULL,
	`anulado` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`orden_id`) REFERENCES `ordenes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `informes_token_idx` ON `informes` (`token_hash`);--> statement-breakpoint
CREATE INDEX `informes_orden_idx` ON `informes` (`orden_id`);--> statement-breakpoint
CREATE INDEX `informes_cliente_idx` ON `informes` (`cliente_id`);--> statement-breakpoint
ALTER TABLE `ordenes` ADD `proxima_revision` text;