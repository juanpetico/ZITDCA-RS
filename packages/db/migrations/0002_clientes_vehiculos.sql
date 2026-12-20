CREATE TABLE `clientes` (
	`id` text PRIMARY KEY NOT NULL,
	`tipo` text NOT NULL,
	`nombre` text NOT NULL,
	`nombre_busqueda` text NOT NULL,
	`rut` text,
	`telefono` text NOT NULL,
	`email` text,
	`contacto_nombre` text,
	`notas` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `clientes_nombre_busqueda_idx` ON `clientes` (`nombre_busqueda`);--> statement-breakpoint
CREATE INDEX `clientes_telefono_idx` ON `clientes` (`telefono`);--> statement-breakpoint
CREATE TABLE `vehiculos` (
	`id` text PRIMARY KEY NOT NULL,
	`cliente_id` text NOT NULL,
	`patente` text NOT NULL,
	`marca` text NOT NULL,
	`modelo` text NOT NULL,
	`anio` integer,
	`notas` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vehiculos_patente_unique` ON `vehiculos` (`patente`);--> statement-breakpoint
CREATE INDEX `vehiculos_cliente_idx` ON `vehiculos` (`cliente_id`);