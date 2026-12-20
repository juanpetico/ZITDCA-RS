# DEPLOY — ZIT'DCA RS

El repo es un monorepo **pnpm workspaces**:

| Carpeta | Qué es | Cómo se despliega |
|---|---|---|
| `apps/web` | Landing Astro (estática) | Cloudflare Pages conectado a Git |
| `apps/admin` | Sistema de administración (SPA React + API Hono en un Worker) | GitHub Actions → Cloudflare Workers |
| `packages/db` | Esquema Drizzle + migraciones D1 | Lo aplica el deploy del admin |
| `packages/shared` | Schemas zod y utilidades compartidas | — |

Requisitos locales: Node 24 (ver `.node-version`) y pnpm 11 (`corepack enable` o `npm i -g pnpm`).

```bash
pnpm install          # instala todo el monorepo
pnpm build            # build de la landing (apps/web/dist)
pnpm dev              # landing (4321) y admin (5173) a la vez
pnpm dev:web          # solo la landing
pnpm dev:admin        # admin en local (Worker + D1/R2 locales)
pnpm typecheck && pnpm test
```

## Landing — Cloudflare Pages (conectado a Git)

### ⚠️ Cambio pendiente en el panel de Pages (hacerlo una vez)

La landing se movió de la raíz a `apps/web`. Mientras no cambies la configuración,
el build antiguo sigue funcionando gracias a un **puente**: `npm run build` en la raíz
construye `apps/web` y copia el resultado a `./dist` (`scripts/copy-web-dist.mjs`).

Para dejarlo bien, en Cloudflare → Workers & Pages → *(proyecto de la landing)* →
**Settings → Builds & deployments → Build configuration → Edit**:

| Campo | Antes | Ahora |
|---|---|---|
| Framework preset | Astro | Astro |
| **Root directory** | `/` | **`apps/web`** |
| **Build command** | `npm run build` | **`pnpm install --frozen-lockfile --filter web && pnpm run build`** |
| Build output directory | `dist` | `dist` (relativo a `apps/web`) |

En **Settings → Variables and secrets** (Production y Preview):

| Variable | Valor | Por qué |
|---|---|---|
| `SKIP_DEPENDENCY_INSTALL` | `1` | Pages no hace su propio `npm install`; lo hace el build command con pnpm |
| `NODE_VERSION` | `24` | Igual que `.node-version` |
| `PNPM_VERSION` | `11.1.3` | Igual que `packageManager` en `package.json` |

En **Settings → Builds & deployments → Build watch paths** (para no reconstruir la landing
cuando solo cambia el admin):

- Include: `apps/web/*`, `pnpm-lock.yaml`, `package.json`, `pnpm-workspace.yaml`

Después: **Deployments → Retry deployment** del último commit y comprueba que la web
se ve igual. Cuando funcione, se pueden borrar `scripts/copy-web-dist.mjs` y la parte
`&& node scripts/copy-web-dist.mjs` del script `build` raíz.

> Si `pnpm` no estuviera disponible en la imagen de build, usa como build command:
> `npx pnpm@11.1.3 install --frozen-lockfile --filter web && npx pnpm@11.1.3 run build`.

### Deploy manual con Wrangler (alternativa)

```bash
pnpm install
pnpm build:web
npx wrangler pages deploy apps/web/dist --project-name zitdca-rs
```

### Variables de entorno

La landing no requiere variables de entorno propias. El sitio es 100% estático.

## Admin — Cloudflare Workers (`apps/admin`)

Un solo Worker sirve la SPA y la API (`/api/*`). Configuración en `apps/admin/wrangler.jsonc`:

| Entorno | Worker | D1 | R2 | URL |
|---|---|---|---|---|
| Local | — | Miniflare (`.wrangler/`) | Miniflare | http://localhost:5173 |
| Staging | `zitdcars-admin-staging` | `zitdcars-staging` | `zitdcars-fotos-staging` | `*.workers.dev` (dominio pendiente) |
| Producción | `zitdcars-admin` | `zitdcars-prod` | `zitdcars-fotos-prod` | `*.workers.dev` (dominio pendiente) |

### Desarrollo local

```bash
pnpm --filter admin user:set           # aplica migraciones y crea la cuenta en la D1 LOCAL
pnpm dev:admin                         # http://localhost:5173 → pide iniciar sesión
```

La D1 local es un archivo SQLite en `apps/admin/.wrangler/state` (Miniflare): funciona sin
internet y sin cuenta de Cloudflare. Para empezar de cero, borra `apps/admin/.wrangler/state`.

Secretos locales: copia `apps/admin/.dev.vars.example` a `apps/admin/.dev.vars` (no se sube).
En local Turnstile es opcional; sin claves el login funciona sin widget.

### Cuenta del admin (usuario + frase)

Una sola cuenta compartida. El script pide el usuario y la frase (mín. 14 caracteres, no se
muestra al escribir), guarda solo el hash PBKDF2 y **cierra todas las sesiones abiertas**:

```bash
pnpm --filter admin user:set                  # local
pnpm --filter admin user:set --env staging    # remoto, pide escribir "staging" para confirmar
pnpm --filter admin user:set --env production # remoto, pide escribir "production" para confirmar
```

Es también la forma de **restablecer la frase** si se olvida (no hay recuperación por email).

Nueva migración: edita `packages/db/src/schema.ts` y corre
`pnpm --filter @zitdcars/db generate --name <nombre>`. Tras cambiar `wrangler.jsonc`,
regenera los tipos con `pnpm --filter admin cf-typegen`.

### Crear los recursos en Cloudflare (una vez, aún NO hecho)

```bash
cd apps/admin
npx wrangler login
npx wrangler d1 create zitdcars-staging     # copia el database_id a env.staging en wrangler.jsonc
npx wrangler d1 create zitdcars-prod        # copia el database_id a env.production
npx wrangler r2 bucket create zitdcars-fotos-staging
npx wrangler r2 bucket create zitdcars-fotos-prod
pnpm db:migrate:staging
```

Los buckets R2 quedan privados (no activar acceso público ni dominio r2.dev).

### Deploy a staging desde GitHub Actions

`.github/workflows/ci.yml` corre typecheck, tests y build en cada PR y push a `master`.
El job **deploy-staging** está apagado hasta que:

1. Existan la D1 y el R2 de staging y el `database_id` real esté en `wrangler.jsonc`.
2. En GitHub → Settings → Secrets and variables → Actions:
   - Secret `CLOUDFLARE_API_TOKEN` (token con permisos *Workers Scripts: Edit*, *D1: Edit*, *Workers R2 Storage: Edit*).
   - Secret `CLOUDFLARE_ACCOUNT_ID`.
   - Variable `STAGING_DEPLOY_ENABLED` = `true`.
3. Exista el environment `staging` en GitHub → Settings → Environments.

Deploy manual a staging: `cd apps/admin && pnpm db:migrate:staging && pnpm deploy:staging`.

### Seguridad del login en staging/producción (antes del primer uso real)

1. **Turnstile:** en Cloudflare → Turnstile → *Add widget* con el hostname del admin.
   - `TURNSTILE_SITE_KEY` (pública): agrégala en `vars` del entorno en `wrangler.jsonc`.
   - `TURNSTILE_SECRET_KEY`: `npx wrangler secret put TURNSTILE_SECRET_KEY --env staging` (y `--env production`).
   - Sin el secreto, el login en staging/producción **falla cerrado** (responde 500) a propósito.
2. **Regla WAF de rate limiting** (el plan gratis incluye 1): *Security → WAF → Rate limiting rules*,
   `URI Path equals /api/auth/login` y `Request Method equals POST`, 5 peticiones / 10 s por IP → Block 1 min.
   Complementa el bloqueo propio de la API (5 fallos → 15 min por IP, tabla `intentos_login`).
3. **Medir la CPU del login** en staging (Workers → *Observability* → CPU time de `POST /api/auth/login`).
   PBKDF2 usa 100.000 iteraciones; si pasa de 10 ms seguido, cambiar a Workers Paid.
4. Crear la cuenta: `pnpm --filter admin user:set --env staging`.

---

## Antes de publicar — Checklist OBLIGATORIO

Edita `apps/web/src/data/site.ts` y reemplaza **todos** los `// TODO`:

- [ ] `whatsapp`: número en formato internacional sin `+` ni espacios (ej: `5255XXXXXXXX`)
- [ ] `phone`: número de teléfono para mostrar
- [ ] `email`: correo de contacto
- [ ] `url`: dominio real (ej: `https://zitdcars.com`)
- [ ] `address`: dirección física del taller
- [ ] `mapsUrl`: enlace de Google Maps a la ubicación real
- [ ] `social.facebook`: URL de la página de Facebook
- [ ] `social.instagram`: URL del perfil de Instagram
- [ ] Precios reales en cada servicio (`precioDesde`)

### Fotos reales

- **Hero:** reemplaza `apps/web/src/assets/brand/hero.jpg` con foto real del taller (alta resolución, horizontal).
- **Galería:** agrega fotos a `apps/web/public/galeria/` (ver comentario en `Galeria.astro`).
- **Logo:** reemplaza `apps/web/src/assets/brand/logo.jpg` con logo de alta calidad.

### Mapa de Google

En `apps/web/src/components/Ubicacion.astro`, sigue las instrucciones del comentario para agregar el iframe real de Google Maps.

---

## Conectar dominio

1. En Cloudflare Pages > tu proyecto > "Custom domains".
2. Agrega tu dominio (ej: `zitdcars.com`).
3. Sigue las instrucciones para agregar registros DNS.
4. Actualiza `site.url` en `apps/web/src/data/site.ts` con el dominio final.
5. Haz un nuevo deploy.

---

## Rendimiento esperado

- Lighthouse Performance: ≥ 90 (mobile)
- Lighthouse Accessibility: ≥ 95
- Core Web Vitals: AVIF/WebP generado por Astro, fuentes self-hosted
- JS bundle: ~132 KB (GSAP + Lenis, solo carga en navegadores que lo soportan)
