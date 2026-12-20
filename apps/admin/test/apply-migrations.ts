import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Se ejecuta antes de cada archivo de test: deja la D1 local con el esquema al día.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
