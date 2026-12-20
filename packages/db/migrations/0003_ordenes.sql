CREATE TABLE `fotos` (
	`id` text PRIMARY KEY NOT NULL,
	`orden_id` text NOT NULL,
	`tipo` text NOT NULL,
	`r2_key` text NOT NULL,
	`r2_key_miniatura` text NOT NULL,
	`content_type` text NOT NULL,
	`bytes` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orden_id`) REFERENCES `ordenes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fotos_orden_idx` ON `fotos` (`orden_id`);--> statement-breakpoint
CREATE TABLE `orden_eventos` (
	`id` text PRIMARY KEY NOT NULL,
	`orden_id` text NOT NULL,
	`tipo` text NOT NULL,
	`texto` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orden_id`) REFERENCES `ordenes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `orden_eventos_orden_idx` ON `orden_eventos` (`orden_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `orden_items` (
	`id` text PRIMARY KEY NOT NULL,
	`orden_id` text NOT NULL,
	`tipo` text NOT NULL,
	`descripcion` text NOT NULL,
	`cantidad` real NOT NULL,
	`precio_unitario` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orden_id`) REFERENCES `ordenes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `orden_items_orden_idx` ON `orden_items` (`orden_id`);--> statement-breakpoint
CREATE TABLE `ordenes` (
	`id` text PRIMARY KEY NOT NULL,
	`numero` integer NOT NULL,
	`vehiculo_id` text NOT NULL,
	`cliente_id` text NOT NULL,
	`estado` text DEFAULT 'recibido' NOT NULL,
	`falta_repuesto` integer DEFAULT false NOT NULL,
	`km` integer,
	`combustible` integer,
	`motivo_cliente` text NOT NULL,
	`estado_recepcion` text NOT NULL,
	`elevador` integer,
	`ingreso_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`entrega_estimada_at` text,
	`entregado_at` text,
	`notas_internas` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`vehiculo_id`) REFERENCES `vehiculos`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ordenes_numero_idx` ON `ordenes` (`numero`);--> statement-breakpoint
CREATE INDEX `ordenes_estado_idx` ON `ordenes` (`estado`);--> statement-breakpoint
CREATE INDEX `ordenes_vehiculo_idx` ON `ordenes` (`vehiculo_id`);--> statement-breakpoint
CREATE INDEX `ordenes_cliente_idx` ON `ordenes` (`cliente_id`);