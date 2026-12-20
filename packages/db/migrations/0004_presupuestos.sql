CREATE TABLE `aprobaciones` (
	`id` text PRIMARY KEY NOT NULL,
	`presupuesto_id` text NOT NULL,
	`decision` text NOT NULL,
	`medio` text NOT NULL,
	`fecha` text NOT NULL,
	`nota` text,
	`respaldo_r2_key` text,
	`user_agent` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`presupuesto_id`) REFERENCES `presupuestos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `aprobaciones_presupuesto_idx` ON `aprobaciones` (`presupuesto_id`);--> statement-breakpoint
CREATE TABLE `limites_uso` (
	`clave` text PRIMARY KEY NOT NULL,
	`conteo` integer NOT NULL,
	`ventana_inicio` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `presupuesto_items` (
	`id` text PRIMARY KEY NOT NULL,
	`presupuesto_id` text NOT NULL,
	`tipo` text NOT NULL,
	`descripcion` text NOT NULL,
	`cantidad` real NOT NULL,
	`precio_unitario` integer NOT NULL,
	`aprobado` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`presupuesto_id`) REFERENCES `presupuestos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `presupuesto_items_presupuesto_idx` ON `presupuesto_items` (`presupuesto_id`);--> statement-breakpoint
CREATE TABLE `presupuestos` (
	`id` text PRIMARY KEY NOT NULL,
	`numero` integer NOT NULL,
	`cliente_id` text NOT NULL,
	`vehiculo_id` text,
	`orden_id` text,
	`estado` text DEFAULT 'borrador' NOT NULL,
	`notas` text,
	`token_hash` text,
	`token_expira_at` text,
	`enviado_at` text,
	`decidido_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`vehiculo_id`) REFERENCES `vehiculos`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`orden_id`) REFERENCES `ordenes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `presupuestos_numero_idx` ON `presupuestos` (`numero`);--> statement-breakpoint
CREATE UNIQUE INDEX `presupuestos_token_idx` ON `presupuestos` (`token_hash`);--> statement-breakpoint
CREATE INDEX `presupuestos_orden_idx` ON `presupuestos` (`orden_id`);--> statement-breakpoint
CREATE INDEX `presupuestos_cliente_idx` ON `presupuestos` (`cliente_id`);--> statement-breakpoint
CREATE INDEX `presupuestos_estado_idx` ON `presupuestos` (`estado`);