# PLAN DE IMPLEMENTACIÓN — Sistema de administración ZIT'DCA RS

> Documento de arranque para una sesión nueva. Resume lo decidido el 20-12-2026
> y define el orden de trabajo. La landing sigue rigiéndose por `PLAN.md`.
> Mockup de referencia (Claude Design): https://claude.ai/artifact/Dwxm3dWyV8un3YK4SP9b5W

---

## 0. Contexto y decisiones ya tomadas

**El taller.** Negocio familiar en Arica. Usan el sistema los dos dueños, Elzir y
Catalina, con **una sola cuenta compartida**, desde el celular y el PC. Hay 1
mecánico (no usa el sistema). Atienden 1–2 autos por día, con 2 elevadores. Hoy
todo pasa por llamada, WhatsApp o en persona: no hay datos que migrar
(la migración de chats de WhatsApp es opcional y va al final).

| Tema | Decisión |
|---|---|
| Usuarios | **1 usuario compartido**, login con usuario + contraseña. Sin roles ni "registrado por" |
| Estados de la orden | Recibido → Presupuesto → En reparación → Listo → Entregado (+ Cancelada). "Falta repuesto" es una etiqueta, no un estado |
| Mecánicos | No se asignan |
| Vehículo | Sin VIN. Patente, marca, modelo, año |
| Aprobación de presupuesto | Por link (WhatsApp) **o** registro manual: decisión, medio, fecha, respaldo opcional. **No se guarda quién aprobó** |
| Agenda | Por elevador (2). Sin reservas desde la landing |
| Caja | Ingresos y gastos con **historial** (no se borra, se anula), abonos, saldos, cierre diario |
| Informes | Exportar por cliente o empresa y rango de fechas (PDF). Caso: secretaria de una empresa |
| Catálogo de servicios | Existe en el admin, pero **no se publica en la landing** hasta que se confirme (flag `visible_web = false`) |
| Repuestos | Se compran por trabajo; stock liviano de cosas "por si acaso" |
| Facturación electrónica | No por ahora |
| WhatsApp | Solo links `wa.me` (gratis). Sin Business API |
| Hosting | Económico, en Cloudflare. Monorepo con foco en seguridad |

---

## 1. Stack

| Capa | Elección | Notas |
|---|---|---|
| Monorepo | **pnpm workspaces** | Migrar la landing de npm a pnpm |
| Landing | Astro (actual) en `apps/web` | Sigue en Cloudflare Pages |
| Admin – frontend | **React + Vite** (SPA) + Tailwind v4 + shadcn/ui | Mismos colores y tipos que la landing (`#0A0B0D`, `#1E5BFF`, Oswald + Inter). Instalable como PWA |
| Admin – API | **Hono** en un Cloudflare Worker | Un solo Worker sirve la SPA (static assets) y `/api/*`, con `@cloudflare/vite-plugin` |
| Base de datos | **Cloudflare D1** (SQLite) + **Drizzle ORM** | Migraciones versionadas en `packages/db` |
| Archivos | **Cloudflare R2**, bucket privado | Fotos de recepción y respaldos de aprobación. URLs firmadas de corta duración |
| Validación | **zod** compartido entre front y API | `packages/shared` |
| Datos en el front | TanStack Query | Router por definir en la fase 0 (React Router o TanStack Router) |
| PDF | `@react-pdf/renderer` (MIT), generado en el navegador | Sin costo de servidor |
| Planilla | No se exporta a CSV ni Excel (decidido el 21-12-2026: no hace falta) | |
| Fotos | Compresión en el navegador antes de subir (máx. ~1600 px, JPEG/WebP) | Ahorra R2 y datos móviles |
| Anti-bots en el login | **Cloudflare Turnstile** (gratis) | Skill `turnstile-spin` disponible |
| Tests | Vitest + `@cloudflare/vitest-pool-workers` | E2E con Playwright para los flujos críticos, más adelante |
| Animación | Motion (MIT) | Solo transiciones sutiles |

**Costo esperado:** US$0 en el plan gratis de Workers. Si el hash de contraseñas
excede los 10 ms de CPU del plan gratis (hay que medirlo en staging), pasar a
Workers Paid (US$5/mes).

---

## 2. Login (sin Cloudflare Access)

Autenticación propia, simple para el usuario y robusta por detrás.

> **Al pasar a producción se suma Cloudflare Access** delante del admin (ver Fase 9). En local y staging se usa solo este login.

**Para el usuario:** pantalla con usuario + contraseña y la casilla "Mantener
sesión en este dispositivo" (marcada por defecto). En el celular se inicia sesión
una vez y queda abierta 30 días, renovándose con el uso.

**Implementación:**
- **Un solo registro** en la tabla `usuario`: `username`, `password_hash`, `salt`, `iteraciones`.
- **Hash:** PBKDF2-SHA256 con WebCrypto. Workers acepta hasta **100.000 iteraciones**: usar ese máximo, con sal aleatoria de 16 bytes y comparación en tiempo constante.
  - Argon2 o bcrypt en JS consumen demasiada CPU en Workers.
  - Como la cuenta es compartida, exigir una **frase de contraseña larga** (≥ 14 caracteres).
- **Sesión:**
  - Token aleatorio de 32 bytes en una cookie `HttpOnly; Secure; SameSite=Lax; Path=/`.
  - En la tabla `sesiones` se guarda solo el **hash** del token, con expiración deslizante de 30 días, dispositivo y última actividad.
- **Fuerza bruta:**
  1. Turnstile en el formulario.
  2. Contador de intentos fallidos por IP: 5 fallos → bloqueo de 15 min (binding de Rate Limiting de Workers, o una tabla en D1).
  3. Regla de rate limiting del WAF sobre `POST /api/auth/login` (el plan gratis incluye 1 regla).
- **CSRF:** `SameSite=Lax` + verificar `Origin` en todo POST/PUT/PATCH/DELETE.
- **Ajustes → Seguridad:**
  - Cambiar contraseña (pide la actual).
  - Lista de **sesiones activas** con botón "Cerrar sesión en todos los dispositivos".
  - Registro de los últimos inicios de sesión.
- **Recuperación:** sin email. Jota la restablece con un script (`pnpm --filter admin reset-password`) que escribe el hash vía `wrangler d1 execute`.
- **Futuro (opcional):** passkeys (huella o Face ID) en cada celular, asociadas a la misma cuenta.

---

## 3. Estructura del monorepo

```
zitdcars/
├─ apps/
│  ├─ web/                 Landing Astro (lo que hoy está en la raíz)
│  └─ admin/
│     ├─ src/client/       SPA React
│     ├─ src/worker/       API Hono (rutas, middleware de auth, servicios)
│     ├─ scripts/          seed, reset-password, backup
│     └─ wrangler.jsonc    entornos staging y production
├─ packages/
│  ├─ db/                  esquema Drizzle + migraciones D1
│  ├─ shared/              schemas zod, tipos, formateadores (CLP, patente, fechas)
│  └─ ui/ (opcional)       tokens de marca compartidos landing ↔ admin
├─ .github/workflows/      ci.yml, deploy.yml
├─ PLAN.md                 plan de la landing
└─ PLAN-ADMIN.md           este documento
```

**Ojo con la landing:** hoy se despliega en Cloudflare Pages desde la raíz del
repo (`npm run build` → `dist`). Al moverla a `apps/web`, cambiar en Pages:
- *Root directory* a `apps/web`.
- El build a pnpm.

Verificar que el deploy siga funcionando **antes** de tocar el admin.

---

## 4. Modelo de datos (D1)

Convenciones:
- Montos en **pesos enteros (CLP)**.
- Fechas en ISO UTC, mostradas en `America/Santiago`.
- Patentes normalizadas: mayúsculas, sin guion ni punto (`RTPX18`), mostradas como `RTPX·18`.
- IDs tipo ULID.
- Nada se borra físicamente en caja ni en órdenes: se anula con motivo.

| Tabla | Campos clave |
|---|---|
| `usuario` | username, password_hash, salt, iteraciones, updated_at |
| `sesiones` | token_hash, expires_at, created_at, last_seen_at, user_agent |
| `intentos_login` | ip, fallos, bloqueado_hasta |
| `clientes` | tipo (persona/empresa), nombre, rut?, telefono, email?, contacto_nombre?, notas |
| `vehiculos` | cliente_id, patente (única), marca, modelo, anio, notas |
| `ordenes` | numero (OT-0001), vehiculo_id, cliente_id, estado, falta_repuesto, km, combustible, motivo_cliente, tipos_trabajo (JSON: mantención, frenos…), estado_recepcion (JSON: carrocería, parachoques…), elevador (1/2/null), ingreso_at, entrega_estimada_at, entregado_at, notas_internas |
| `orden_items` | orden_id, tipo (mano_obra/repuesto), descripcion, cantidad, precio_unitario |
| `presupuestos` | numero (P-0001), cliente_id, vehiculo_id, orden_id?, estado (borrador/enviado/aprobado/aprobado_parcial/rechazado), total, token_hash, token_expira_at, enviado_at |
| `presupuesto_items` | igual que `orden_items` + `aprobado` (para la aprobación parcial) |
| `aprobaciones` | presupuesto_id, decision, medio (link/presencial/llamada/whatsapp), fecha, respaldo_r2_key?, nota |
| `fotos` | orden_id, r2_key, tipo (recepcion/antes/despues/respaldo), created_at |
| `citas` | inicio_at, duracion_min, elevador, cliente_id?, vehiculo_id?, orden_id?, descripcion |
| `movimientos_caja` | fecha, tipo (ingreso/gasto), categoria (pago_ot/abono/repuesto_ot/repuesto_stock/otro), monto, medio (efectivo/transferencia/debito/credito), orden_id?, concepto, anulado, motivo_anulacion |
| `cierres_caja` | fecha, efectivo_esperado, efectivo_contado, diferencia, nota |
| `repuestos_stock` | nombre, cantidad, minimo, costo_ref |
| `servicios_catalogo` | nombre, categoria, precio_desde, visible_web (default false) |
| `recordatorio_envios` | vehiculo_id, tipo, enviado_at |
| `bitacora` | entidad, entidad_id, accion, detalle (JSON), created_at |

El saldo de una orden se calcula: total de ítems menos pagos no anulados. Los
recordatorios de mantención salen de una consulta (último servicio de aceite
hace 6 meses o más) y no tienen tabla propia, salvo el registro de envíos.

---

## 5. Entornos y despliegue

| Entorno | Worker | D1 / R2 | Dominio (por confirmar) |
|---|---|---|---|
| Local | `wrangler dev` / Vite | D1 y R2 locales (Miniflare) + seed con datos falsos | localhost |
| Staging | `zitdcars-admin-staging` | `zitdcars-staging` / `zitdcars-fotos-staging` | `admin-staging.<dominio>` |
| Producción | `zitdcars-admin` | `zitdcars-prod` / `zitdcars-fotos-prod` | `admin.<dominio>` |

**Secretos:** `TURNSTILE_SECRET_KEY` y otros en `wrangler secret`, por entorno.
Nunca en el repo. `.dev.vars` va en `.gitignore`.

**CI (GitHub Actions):**
- En cada PR: typecheck + lint + tests + deploy a staging.
- Push a `master`: migraciones D1 en producción + deploy del Worker.
- La landing sigue con el deploy Git de Pages.

**Respaldos:**
- D1 Time Travel (restaurar a cualquier punto reciente).
- Un cron semanal exporta D1 a R2.
- Una copia fuera de Cloudflare (por definir: Drive o el futuro mini servidor).

---

## 6. Fases

Cada fase termina desplegada en staging y probada desde el celular.
**MVP = fases 0 a 6.**

### Fase 0 — Monorepo e infraestructura
- [ ] pnpm workspaces; mover la landing a `apps/web` sin romper su deploy en Pages
- [ ] Crear `apps/admin` (Vite + React + Hono + plugin de Cloudflare), `packages/db` y `packages/shared`
- [ ] Crear D1 y R2 para staging y producción; `wrangler.jsonc` con entornos
- [ ] Drizzle con la primera migración; script de seed
- [ ] CI: typecheck, tests y deploy a staging
- **Listo cuando:** la landing se despliega igual que antes y `/api/health` responde en staging.

### Fase 1 — Login y seguridad base
- [x] Tablas `usuario`, `sesiones`, `intentos_login`, `inicios_sesion`; script `pnpm --filter admin user:set` para crear o restablecer el usuario
- [x] Login + Turnstile, cookie de sesión, middleware que protege `/api/*`, verificación de `Origin`
- [x] Bloqueo por intentos fallidos (5 → 15 min por IP)
- [ ] Regla WAF (al desplegar; pasos en DEPLOY.md)
- [x] Ajustes: cambiar contraseña, sesiones activas, cerrar las demás, últimos inicios de sesión
- [x] Encabezados de seguridad (CSP, HSTS, `X-Frame-Options`): Hono en la API, `public/_headers` en la SPA
- [x] Base visual: shadcn/ui con la paleta del mockup, login, sidebar (PC) y barra inferior (celular), secciones provisorias
- [x] Modo claro y oscuro (oscuro por defecto; Claro / Oscuro / Según el sistema en Ajustes, guardado por dispositivo)
- [ ] Medir la CPU del login en staging (decide plan gratis o Paid)
- **Listo cuando:** sin sesión todo devuelve 401; 5 fallos bloquean la IP; la sesión dura 30 días en el celular.

### Fase 2 — Clientes y vehículos
- [x] CRUD de clientes (persona o empresa) y vehículos; varios vehículos por cliente; patente única; traspaso de dueño
- [x] Búsqueda global por patente o nombre, con la patente normalizada (Ctrl+K o `/`; también por teléfono y RUT)
- [x] Ficha del vehículo con su historial (vacío por ahora)
- Nota: un cliente con vehículos no se puede borrar (409). En la Fase 3, impedir borrar un vehículo con órdenes.

### Fase 3 — Órdenes de trabajo y recepción móvil
- [x] Recepción desde el celular: patente → reconoce el cliente; km, combustible, motivo, estado al recibir, elevador (patente nueva: se registra vehículo y dueño ahí mismo; avisa si ya hay una orden abierta)
- [x] Fotos: compresión en el navegador (1600 px WebP/JPEG + miniatura de 400 px) → R2 → miniaturas
  - Cambio respecto del plan: en vez de URLs firmadas, las fotos se suben y se sirven **a través del Worker** (`/api/fotos/:id`, con sesión). R2 sigue privado, no hacen falta credenciales S3 y funciona igual con la R2 local de Miniflare. Revisar el costo de CPU al desplegar.
- [x] Detalle de la orden: estados, etiqueta "Falta repuesto", ítems, notas internas, bitácora automática; elevador único por orden activa, sin bloquear: elegir uno ocupado baja al otro auto y lo anota en su bitácora (los datos se ponen al día una vez al día y pueden estar atrasados); se libera al pasar a Listo, al entregar o al cancelar
- [x] Botón "Avisar por WhatsApp" (`wa.me` con mensaje prellenado, p. ej. "tu auto está listo")
- [x] **Subir fotos desde el celular estando en el PC** (QR, botón «Desde el celular» en las fotos de la orden):
  - En el detalle de la orden (PC), botón "Subir fotos desde el celular" que muestra un QR.
  - El QR lleva el link normal del admin (`/ordenes/<id>?fotos=1`), que abre la orden directo en la subida de fotos. Usa la sesión que el celular ya tiene: **sin link público ni token nuevo**. Si el celular no tiene sesión, pasa por el login y vuelve a la orden.
  - La subida reutiliza la de la recepción (compresión en el navegador → Worker → R2).
  - Mientras el QR está abierto, el PC consulta las fotos cada ~3 s (`refetchInterval` de TanStack Query); al llegar una nueva avisa ("2 fotos nuevas") y cierra el QR. Sin WebSockets ni Durable Objects.
  - QR generado en el navegador con una librería MIT (p. ej. `qrcode`).
  - En desarrollo, si el PC abre el admin como `localhost`, el QR usa la IP del PC en la red local (Vite la entrega como `__IP_LAN__`), porque el celular no puede abrir `localhost`.
  - Después, opcional: el admin como destino de "Compartir" en el celular (Web Share Target de la PWA) para mandar fotos de la galería a una orden; bien soportado en Android, limitado en iPhone.
- Nota: las órdenes no se borran (se cancelan). Un vehículo o cliente con órdenes no se puede borrar. La orden queda a nombre del dueño que tenía el auto al recibirlo.

### Fase 4 — Presupuestos y aprobación
- [x] Presupuesto con ítems (mano de obra o repuesto), desde una orden o suelto
- [x] **Link público** `/p/<token>`:
  - Token de 128 bits; en la base solo su hash.
  - Vence en 15 días.
  - Rate limit en la ruta.
  - Muestra el detalle; el cliente aprueba, aprueba en parte o rechaza.
- [x] **Registro manual:** decisión, medio (presencial/llamada/WhatsApp), fecha, respaldo opcional (foto del papel o firma en pantalla) y nota
- [x] Al aprobar: los ítems aprobados pasan a la orden, que queda "En reparación"; se registra en la bitácora
- [x] Enviar por WhatsApp (link `wa.me` con el link del presupuesto)

> Probada en local (escritorio y vista de celular); falta desplegarla en staging. Notas:
> - Como solo se guarda el hash, el link no se puede volver a mostrar: "reenviar" genera uno nuevo y anula el anterior.
> - El rate limit vive en D1 (tabla `limites_uso`, ventana fija por IP: 60 vistas o 10 respuestas cada 10 min). Al desplegar, sumar una regla de WAF para `/api/p/*`.
> - **Al desplegar:** si el admin queda detrás de Cloudflare Access, excluir `/p/*` y `/api/p/*`, porque el cliente entra sin cuenta.
> - Un presupuesto ya respondido no se edita; si el cliente cambia de opinión, se hace otro.

### Fase 5 — Caja y pagos con historial
- [x] Ingresos (pago total o abono a una orden) y gastos (repuesto cargado a una orden o para stock)
- [x] Historial filtrable por período; anular con motivo (nunca borrar)
- [x] Saldos pendientes por orden; cierre de caja diario (efectivo esperado vs. contado)

> Probada en local (escritorio y vista de celular); falta desplegarla en staging. Notas:
> - Cada movimiento guarda `fecha` (instante UTC) y `dia` (fecha en Chile), para filtrar y cerrar por día sin calcular husos en SQL.
> - Efectivo esperado = fondo inicial + ingresos en efectivo − gastos en efectivo del día. El fondo se propone con lo contado en el último cierre.
> - Un día cerrado no admite movimientos nuevos ni anulaciones. Para corregir, se anula el cierre (con motivo) y se cierra de nuevo; el cierre anulado queda en el historial.
> - El saldo de la orden = total de ítems − ingresos vigentes. Se permite cobrar de más (queda "a favor"); la pantalla avisa. Los gastos de repuestos cargados a la orden no cambian el saldo.
> - No se cargan pagos ni gastos a una orden cancelada.
> - "Por cobrar" lista primero las órdenes ya entregadas con saldo (deudas) y después las activas.

### Fase 6 — Historial e informes exportables
> Lista (21-12-2026). El PDF sale con "Imprimir → Guardar como PDF" del navegador sobre una hoja blanca con la marca del taller (sin librería ni servicio externo).

- [x] Historial por vehículo y por cliente o empresa (botón «Informe» en las fichas)
- [x] **Informe** (pantalla Informes):
  - Filtros: cliente o empresa, rango de fechas, vehículos.
  - Opciones: incluir precios, fotos, kilometraje.
  - Salida: PDF con la marca del taller (sin CSV ni Excel).
- [x] Compartir: descargar, o un link temporal para mandar por WhatsApp (mismo esquema de token que el presupuesto)
- [x] **Informe de entrega** (tarjeta en la orden y vista `/informes/entrega/<orden>`) (una sola orden, para el cliente al entregar el auto):
  - Contenido: trabajos realizados (ítems de la orden), kilometraje, fotos del antes y después (`fotos.tipo` = antes/despues) y la recomendación para la próxima visita.
  - Campo nuevo en `ordenes`: `proxima_revision` (texto, p. ej. "Revisar pastillas de freno en ~5.000 km"). Se completa al pasar la orden a "Listo" o "Entregado".
  - Compartir por WhatsApp con un link público `/i/<token>`: mismo esquema que el presupuesto (token de 128 bits guardado como hash, vencimiento, rate limit, `noindex`). También se puede descargar en PDF con la marca del taller.
  - Botón "Enviar informe de entrega" en el detalle de la orden; el envío queda en la bitácora.

### Fase 7 — Agenda, pantalla "Hoy" y recordatorios
- [ ] Agenda por día con los 2 elevadores; citas vinculadas a cliente, vehículo u orden
- [ ] Pantalla "Hoy" como en el mockup: elevadores, órdenes activas, agenda, pendientes, por cobrar
- [ ] Recordatorios de mantención (6 meses desde el último cambio de aceite) con botón de WhatsApp y registro del envío
- [ ] **Vista "Poner al día"** (en "Hoy"): el jefe de taller actualiza todo de una vez al final del día (ver CLAUDE.md). Órdenes activas en una lista con los botones de estado, elevador y "Falta repuesto" a la vista, sin abrir cada ficha. Destacar las que llevan días sin cambios y las que están en Listo sin entregar
- [ ] **Seguimiento del auto para el cliente** (link público `/s/<token>`, uno por orden):
  - Se manda por WhatsApp al guardar la recepción (botón "Enviar seguimiento por WhatsApp"; también en el detalle de la orden). Mensaje tipo "Recibimos tu Yaris, aquí puedes ver cómo va: …".
  - No pide trabajo extra: la página solo muestra lo que ya está en la orden.
  - Contenido:
    - Marca del taller, nombre de pila del cliente, vehículo (patente, marca, modelo, año) y número de orden.
    - Pasos: Recibido → Presupuesto → En reparación → Listo para retirar → Entregado, con el actual destacado y la fecha en que se llegó a cada uno. Cancelada: "Esta orden fue cerrada".
    - Entrega estimada, si está cargada.
    - En "Presupuesto": botón "Revisar y aprobar presupuesto" que lleva al link `/p/<token>` existente.
    - **Saldo por pagar en cualquier estado** (total aprobado, abonos y saldo), con los datos para transferir y un botón de WhatsApp para avisar el pago. Sin pasarela de pago: el pago se registra en Caja como hoy.
    - En "Listo": horario de retiro, lo que se hizo y "Cómo llegar" (Maps).
    - Botón "Escribir al taller" (`wa.me`).
    - Al entregar, la misma página pasa a mostrar el **informe de entrega** (fotos del antes y después, próxima revisión).
  - **Sin promesas que dependan de actualizar datos a tiempo:** la página no muestra "Falta repuesto" ni textos tipo "te avisamos cuando llegue". Las fechas son las del registro (pueden ir atrasadas si se pone al día al final del día).
  - Nunca muestra: bitácora, notas internas, elevador, teléfono ni apellido del cliente, fotos de recepción.
  - Mismo esquema que los otros links: token de 128 bits guardado como hash, rate limit, `noindex`. Activo mientras la orden está abierta y 30 días después de entregada. Reenviar invalida el link anterior.
  - Sin notificaciones automáticas: el cliente ve los cambios al abrir el link; el aviso "tu auto está listo" sigue saliendo a mano por WhatsApp.
- [ ] **Fechas ajustables** al registrar con atraso: al marcar ingreso, entrega o un pago, elegir cuándo pasó ("ahora" por defecto, o más temprano / ayer). Así los tiempos en taller, la caja del día y los informes no toman la hora en que se anotó

### Fase 8 — Repuestos y catálogo
- [ ] Stock liviano: cantidad, mínimo, alerta de stock bajo; descuento manual al usarlo en una orden
- [ ] Catálogo de servicios con precios de referencia para armar presupuestos rápido; `visible_web = false`

### Fase 9 — Endurecimiento y lanzamiento
- [ ] Auditoría con `cloudflare/security-audit-skill` + revisión manual de los hallazgos
- [ ] Respaldos automáticos probados (restaurar en staging)
- [ ] Dominio de producción, PWA instalable en los celulares de Elzir y Catalina
- [ ] **Cloudflare Access delante del admin en producción** (plan Zero Trust gratis, hasta 50 usuarios):
  - Aplicación de Access sobre `admin.<dominio>` con una política que permita solo los correos de Elzir, Catalina y Jota. Entran con un código que llega al correo (o con Google); la sesión de Access dura lo que se configure (p. ej. 30 días) para no pedirlo seguido en el celular.
  - **Rutas que deben quedar fuera de Access** (política *Bypass*), porque las abren los clientes o la landing: `/p/*`, `/i/*`, `/s/*` y sus `/api/p/*`, `/api/i/*`, `/api/s/*`, y `/api/sitio/publicado` (Fase 10). Probar cada link público desde una ventana sin sesión después de activarlo.
  - El Worker valida el JWT de Access (`Cf-Access-Jwt-Assertion`, contra el *team domain* y el AUD de la aplicación) en las rutas protegidas, para que nadie entre llamando directo a la URL `*.workers.dev`. Desactivar `workers_dev` en producción.
  - El login propio se mantiene como segunda capa (sesión de 30 días, una sola cuenta). Decidir al activarlo si se quita Turnstile, que con Access deja de ser necesario.
  - Recuperación: si alguien cambia de correo, se edita la política en el panel de Zero Trust (Jota).
- [ ] Mini capacitación: recibir un auto, presupuesto, cobro e informe

### Fase 10 — Sitio web (administrar la landing desde el panel)
> La sección "Sitio web" ya está en el nav lateral como página provisoria (`/sitio-web`). Hoy los datos de la landing viven en `apps/web/src/data/*.ts` y cambiarlos exige editar código y redeployar.

- [ ] **Qué se edita** (pestañas dentro de "Sitio web"):
  - **Datos generales** (`site.ts`): nombre, eslogan, descripción, WhatsApp y mensaje prellenado, teléfono, correo, dirección, link de Maps, horario y redes sociales.
  - **Servicios y precios** (`servicios.ts`): categorías y servicios con "precio desde", foto opcional y orden. Se apoya en el catálogo de la Fase 8: cada servicio del catálogo con `visible_web = true` aparece en la landing.
  - **Trabajos recientes** (`trabajos.ts`): galería antes/después con categoría. Opción "Publicar en la web" desde las fotos de una orden (sin patente ni datos del cliente a la vista; se revisa la foto antes de publicar).
  - **Cifras y razones** (`stats.ts`, `razones.ts`): textos cortos y orden.
- [ ] **Borrador y publicación:**
  - Los cambios quedan en borrador; un botón **"Publicar cambios"** los manda a la landing. "Ver cómo queda" abre una vista previa.
  - La landing sigue siendo estática (rápida y gratis en Pages): "Publicar" guarda una versión y dispara el *deploy hook* de Cloudflare Pages (secreto en Wrangler). En el build, Astro lee esa versión desde una ruta pública de solo lectura del admin (`/api/sitio/publicado`) y descarga las fotos a `dist`. Si la API no responde, el build usa los `.ts` actuales como respaldo.
  - Historial de versiones publicadas con "volver a esta versión".
- [ ] **Datos:** tablas `sitio_config` (clave → JSON, para datos generales), `sitio_servicios` (o `servicios_catalogo` + `visible_web`), `sitio_trabajos` (fotos en R2), `sitio_cifras`, `sitio_razones` y `sitio_versiones` (snapshot JSON de cada publicación). Validación zod compartida en `packages/shared`.
- [ ] **Seguridad:** la edición exige sesión como todo el admin. La ruta pública solo entrega la última versión publicada (nunca el borrador), con caché y rate limit. Las fotos de la galería se copian a la landing; R2 sigue privado.
- [ ] Migrar los datos actuales de `apps/web/src/data/*.ts` como primera versión publicada.
- **Por decidir:** la landing ya muestra precios (sección `Precios.astro`), pero la sección 0 dice que el catálogo no se publica hasta confirmarlo. Definir si los precios de la web salen del catálogo o se mantienen aparte.

### Después del MVP (backlog)
- **Diagnóstico visual en dos niveles** (Konva, MIT; transiciones con Motion). Se marca al diagnosticar y el cliente lo ve en el link del presupuesto (`/p/<token>`) y en el del informe de entrega (`/i/<token>`):
  - **Nivel 1 — vista general:**
    - Silueta genérica del auto según la carrocería del vehículo (sedán, camioneta o SUV).
    - Zonas marcables: frenos delanteros y traseros, suspensión, motor, neumáticos, carrocería, luces.
    - Cada zona se pinta según su estado: **rojo** urgente, **amarillo** para la próxima visita, sin color si está bien.
  - **Nivel 2 — detalle de la zona:**
    - Al tocar una zona se abre un dibujo de cerca de esa parte, con la pieza afectada resaltada (p. ej. el freno con el disco y la pastilla marcada).
    - Al lado, la foto real de la pieza tomada en el taller.
  - **Experiencia del cliente:** animación suave al entrar al detalle, textos simples ("Pastillas al 20 %: cambiar pronto"), legible en el celular y sin necesidad de saber de mecánica.
  - **Datos:**
    - Campo nuevo `carroceria` en `vehiculos` (sedan/camioneta/suv).
    - Tabla nueva `diagnostico_zonas`: orden_id, zona, pieza?, severidad (urgente/proxima/ok), nota, foto_id?.
    - Las zonas amarillas alimentan el campo `proxima_revision` del informe de entrega.
  - **Ilustraciones:** un set fijo de SVG propios (3 siluetas + un detalle por zona); no usar dibujos de terceros sin licencia.
- Marcar rayones y abolladuras sobre la silueta en la recepción (misma base del diagnóstico visual)
- Passkeys para entrar con huella
- Migración opcional de chats de WhatsApp (exportar → extraer con Claude → revisar → importar como "historial importado")
- Mini servidor en el taller (Raspberry Pi 5 + Frigate): patente sugerida al llegar y foto de llegada adjunta a la orden
- Publicar el catálogo en la landing (cuando se confirme)
- **Informe: más contenido y filtros** (propuesto el 21-12-2026, **por decidir**; nada de esto está aprobado). Hoy cada orden trae fechas, vehículo, km, motivo, ítems, fotos antes/después y próxima revisión; los selectores son precios, fotos y km. Opciones, de más a menos útil:
  1. **Resumen por vehículo** al inicio: visitas, total gastado, último km, última visita y la recomendación pendiente más reciente. Siempre visible (montos solo con precios). Pensado para la secretaria de una empresa con flota.
  2. **Pagos y saldo** (selector): pagos de cada orden (fecha y medio) y lo que queda por pagar. Los datos ya están en Caja.
  3. **Tipo de trabajo**: las etiquetas (Frenos, Mantención…) en cada orden y un filtro por tipo (p. ej. "solo mantenciones del año").
  4. **Trabajos recomendados no aprobados** (selector): ítems de presupuestos rechazados o sin respuesta ("Pastillas traseras, recomendado en marzo"). Recordatorio para el cliente y trabajo de vuelta para el taller. Los datos ya están en presupuestos.
  5. **Qué órdenes incluir**: filtro con "Solo entregadas" por defecto (hoy entran también las en curso y las canceladas).
  6. **Quitar el selector de kilometraje** y mostrarlo siempre: no es sensible y da contexto al historial. El de precios sí se mantiene (informe para el chofer y no para quien paga).
  - Descartado por ahora: estado al recibir, combustible y fotos de recepción (protegen al taller; no le aportan al cliente en un historial).

---

## 7. Checklist de seguridad (transversal)

- [ ] Toda ruta `/api/*` pasa por el middleware de sesión, salvo `auth/login`, `health` y los links públicos con token
- [ ] Validación zod de toda entrada; consultas solo vía Drizzle (parametrizadas)
- [ ] R2 sin acceso público; URLs firmadas de pocos minutos
- [ ] Tokens públicos: aleatorios, guardados como hash, con vencimiento y rate limit
- [ ] Cookies `HttpOnly`, `Secure`, `SameSite`; verificación de `Origin`
- [ ] CSP estricta en el admin; `noindex` en el admin y en los links públicos
- [ ] Secretos solo en Wrangler/GitHub; Dependabot activo; rama `master` protegida
- [ ] Datos personales: los mínimos necesarios (Ley 19.628 / 21.719); fotos solo del vehículo

---

## 8. Preguntas abiertas (resolver al inicio de la fase 0)

1. **Dominio real:** ¿está comprado `zitdcars.cl`? ¿Está en Cloudflare DNS?
2. **Deploy de la landing:** ¿Pages conectado a Git o deploy manual con Wrangler?
3. ¿Se quiere un selector "¿Quién está usando?" (Elzir/Catalina, sin contraseña aparte) solo para la bitácora, o se omite? Propuesta: omitirlo.
4. ¿El informe de la secretaria necesita planilla, o basta el PDF? → Basta el PDF (21-12-2026).
5. ¿Cuánto tiempo se guardan las fotos de recepción? Propuesta: indefinido, comprimidas.

---

## 9. Cómo arrancar la próxima sesión

Prompt sugerido:

> Lee `PLAN-ADMIN.md` y comienza la **Fase 0**. Antes de mover la landing,
> confirma conmigo las preguntas abiertas 1 y 2.

Si se usa el flujo SDD: `/sdd-new admin-fase-0-monorepo`, con este documento como
insumo de la propuesta. Avanzar una fase por cambio.
