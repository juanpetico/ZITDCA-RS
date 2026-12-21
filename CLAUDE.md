# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es este repo

Sistema del taller mecánico ZIT'DCA RS (Arica, Chile): la landing pública y el panel de administración. El taller es familiar y chico (1–2 autos por día, 2 elevadores). Los dueños, Elzir y Catalina, usan el panel con **una sola cuenta compartida**, desde el celular y el PC. Todo el texto de la UI, el código de dominio, los comentarios y los commits van en español de Chile.

**Cómo se usa el panel en el día a día (manda sobre el diseño):** el jefe de taller no registra cada acción en el momento. Se da un rato en algún momento del día para poner todo al día de una vez, salvo que alguien lo ayude. Por eso:
- Los datos del panel pueden estar atrasados horas: un elevador "ocupado" o una orden "en reparación" pueden ya no serlo. Nada debe bloquear por un dato viejo; avisar y permitir corregirlo ahí mismo.
- La puesta al día tiene que ser rápida: pocos toques por orden, cambios desde la lista o el resumen sin abrir cada ficha, y nada que exija registrar pasos intermedios (como subir y bajar del elevador).
- La hora en que se registra algo no siempre es la hora en que pasó. Donde la fecha importa (ingreso, entrega, pagos), conviene poder ajustarla.
- Lo único que conviene hacer en el momento es lo que no se puede reconstruir después: la recepción con el cliente presente (motivo y fotos).

Documentos que mandan:
- `PLAN-ADMIN.md`: alcance, decisiones, modelo de datos y fases del admin. Las casillas marcadas indican lo hecho. Léelo antes de empezar una fase y márcalo al terminar.
- `PLAN.md`: plan de la landing.
- `DEPLOY.md`: despliegue (Pages, D1/R2, secretos, regla WAF). **El despliegue está en pausa hasta que el usuario lo pida.**
- `PLAN-VOZ.md`: borrador del asistente de voz, sin código todavía.

## Comandos

pnpm 11 con workspaces y Node 24 (`.node-version`). Desde la raíz:

```bash
pnpm install
pnpm --filter admin db:migrate:local   # aplica las migraciones a la D1 local (Miniflare, en apps/admin/.wrangler)
pnpm --filter admin user:set           # crea o restablece la cuenta del admin en la D1 local
pnpm dev                               # landing en :4321 + admin en :5173 (pnpm dev:web / dev:admin por separado)
pnpm typecheck                         # tsc en todos los paquetes (lo mismo que el CI)
pnpm test                              # vitest en admin y shared
pnpm build:web && pnpm build:admin
```

Un solo archivo o un solo test:

```bash
pnpm --filter admin exec vitest run test/caja.test.ts
pnpm --filter admin exec vitest run test/caja.test.ts -t "anula"
pnpm --filter @zitdcars/shared exec vitest run src/patente.test.ts
```

Migraciones nuevas: edita `packages/db/src/schema.ts` y corre `pnpm --filter @zitdcars/db generate`. Drizzle Kit solo genera el SQL en `packages/db/migrations/`; quien las aplica es Wrangler desde `apps/admin` (`db:migrate:local|staging|production`). No edites migraciones ya commiteadas.

No hay linter configurado. El CI (`.github/workflows/ci.yml`) corre typecheck, tests y los dos builds. El job de deploy a staging está apagado con la variable `STAGING_DEPLOY_ENABLED`.

## Arquitectura

```
apps/web        Landing Astro (Cloudflare Pages). `pnpm build` en la raíz copia apps/web/dist a ./dist
                (scripts/copy-web-dist.mjs) mientras Pages siga con Root "/"; ver DEPLOY.md.
apps/admin      Un solo Cloudflare Worker: SPA React (src/client) + API Hono (src/worker).
packages/db     Esquema Drizzle + migraciones D1 (@zitdcars/db).
packages/shared Schemas zod, tipos y formateadores compartidos front/API (@zitdcars/shared).
```

### Admin: un Worker, dos mitades

- `@cloudflare/vite-plugin` arma ambas mitades con `vite`. `wrangler.jsonc` sirve la SPA como static assets (`not_found_handling: single-page-application`) y manda `/api/*` primero al Worker (`run_worker_first`). Los entornos son local (por defecto), `staging` y `production`. En el build se eligen con `CLOUDFLARE_ENV`.
- Bindings: `DB` (D1) y `FOTOS` (R2 privado). Los tipos de `Env` salen de `wrangler types` (`pnpm --filter admin cf-typegen`).
- Los secretos locales van en `apps/admin/.dev.vars` (ver `.dev.vars.example`). Sin claves de Turnstile, el login local funciona sin el widget.

### API (`src/worker`)

- `index.ts` encadena el middleware en este orden:
  1. `secureHeaders` (CSP `'none'`).
  2. `no-store` + `noindex`.
  3. `verificarOrigen`: CSRF. Todo método no seguro debe traer un `Origin` igual al del admin.
  4. `conDb`: un cliente Drizzle por request, en `c.get('db')`.
  5. `requerirSesion`, salvo en las rutas públicas.
- Todo `/api/*` exige sesión, incluso las rutas inexistentes (sin sesión responden 401). Las únicas excepciones son `RUTAS_PUBLICAS` (`/api/health`, `/api/auth/config`, `/api/auth/login`) y los links públicos con token `/api/p/*` (presupuesto) y `/api/i/*` (informe de entrega). Una ruta pública nueva hay que agregarla ahí a propósito.
- `auth/`: login propio.
  - Contraseña con PBKDF2-SHA256 vía WebCrypto, a 100.000 iteraciones, el máximo de Workers.
  - Cookie de sesión `HttpOnly`. En la tabla `sesiones` se guarda solo el hash del token, con expiración deslizante de 30 días.
  - Bloqueo por IP tras intentos fallidos y Turnstile opcional.
- Links públicos: token aleatorio de 128 bits, en la base solo su hash, con vencimiento y rate limit (`lib/limite.ts`).
- Las fotos se suben y se sirven **a través del Worker** (`/api/fotos/:id`, con sesión), no con URLs firmadas de R2. El navegador las comprime antes de subirlas.
- Errores: `{ error: '<codigo_snake_case>' }`, con errores por campo en `datos_invalidos`. El cliente los recibe como `ApiError` (`src/client/lib/api.ts`).

### Front (`src/client`)

- Rutas por archivo con TanStack Router: `src/client/routes`.
  - `_app/*` es la zona con sesión (shell con sidebar en PC y barra inferior en el celular).
  - `login.tsx` es el login.
  - `p/` es la vista pública del presupuesto.
- `routeTree.gen.ts` lo genera el plugin al correr `vite`: no lo edites a mano. Si aparece modificado sin cambios de rutas, suele ser solo el salto de línea.
- Datos con TanStack Query. `api(path, schema, opts)` valida cada respuesta con el schema zod de `@zitdcars/shared`, y `src/client/lib/*.ts` agrupa las queries por módulo.
- UI con shadcn/ui (`components/ui`, `components.json`) + Tailwind v4, en modo claro y oscuro (`lib/tema.ts`, `public/tema.js`). La marca usa azul `#1E5BFF`, dorado `#C9A24B`, Oswald para títulos e Inter para texto.
- Alias `@` → `src/client`.

### Tests

`apps/admin/test/*.test.ts` corren **dentro de workerd** con `@cloudflare/vitest-plugin` y los bindings locales de `wrangler.jsonc`. Cada archivo parte con una D1 aislada y todas las migraciones aplicadas (`test/apply-migrations.ts`). Son tests de integración contra la API real vía `test/helpers.ts`: `crearUsuario()`, `login(ip)`, `cookieDe()` y `api(path, { method, cookie, body })`. `helpers.api` ya agrega el `Origin` correcto. Usa IPs distintas en los logins (p. ej. `login('10.1.0.1')`) para no chocar con el bloqueo por intentos fallidos.

## Convenciones del dominio

- Montos en **pesos chilenos enteros (CLP)**, sin decimales.
- Fechas guardadas en ISO UTC y mostradas en `America/Santiago`.
- IDs tipo ULID (`nuevoId()` en `auth/crypto.ts`).
- Patentes normalizadas (mayúsculas, sin guion ni punto: `RTPX18`) y mostradas como `RTPX·18`. RUT y teléfono también se normalizan. Usa los helpers de `packages/shared` (`patente.ts`, `formato.ts`), no reimplementes.
- **Nada se borra físicamente** en caja ni en órdenes. Los movimientos se anulan con motivo y las órdenes se cancelan. Un cliente o vehículo con órdenes no se puede borrar (409).
- Estados de la orden: Recibido → Presupuesto → En reparación → Listo → Entregado (+ Cancelada). "Falta repuesto" es una etiqueta, no un estado.
- Sin roles ni "registrado por" ni "quién aprobó": hay un solo usuario. Los cambios relevantes quedan en la tabla `bitacora`.
- WhatsApp solo con links `wa.me`. No hay Business API ni facturación electrónica.
