CREATE TABLE `cierres_caja` (
	`id` text PRIMARY KEY NOT NULL,
	`dia` text NOT NULL,
	`fondo_inicial` integer NOT NULL,
	`ingresos_efectivo` integer NOT NULL,
	`gastos_efectivo` integer NOT NULL,
	`efectivo_esperado` integer NOT NULL,
	`efectivo_contado` integer NOT NULL,
	`diferencia` integer NOT NULL,
	`nota` text,
	`anulado` integer DEFAULT false NOT NULL,
	`motivo_anulacion` text,
	`anulado_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cierres_caja_dia_vigente_idx` ON `cierres_caja` (`dia`) WHERE "cierres_caja"."anulado" = 0;--> statement-breakpoint
CREATE INDEX `cierres_caja_dia_idx` ON `cierres_caja` (`dia`);--> statement-breakpoint
CREATE TABLE `movimientos_caja` (
	`id` text PRIMARY KEY NOT NULL,
	`fecha` text NOT NULL,
	`dia` text NOT NULL,
	`tipo` text NOT NULL,
	`categoria` text NOT NULL,
	`monto` integer NOT NULL,
	`medio` text NOT NULL,
	`orden_id` text,
	`concepto` text,
	`anulado` integer DEFAULT false NOT NULL,
	`motivo_anulacion` text,
	`anulado_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orden_id`) REFERENCES `ordenes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `movimientos_caja_dia_idx` ON `movimientos_caja` (`dia`);--> statement-breakpoint
CREATE INDEX `movimientos_caja_orden_idx` ON `movimientos_caja` (`orden_id`);