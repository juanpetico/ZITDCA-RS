# Plan: asistente de voz para el admin (Gemini Live API)

> Borrador del 21-12-2026, actualizado el mismo día con las decisiones de Jota: **responde hablando**,
> **se confirma hablando** (manos ocupadas) y **todo se puede deshacer**. Todavía no hay código. Los datos de Gemini (modelos, precios, límites)
> salen de la documentación oficial de Google leída ese día. Cambian seguido: hay que revisarlos
> antes de empezar.

## 1. Qué se busca

Elzir o Catalina tocan un botón en el celular, hablan y el sistema actualiza las órdenes:

- "A la Hilux agrégale cambio de pastillas, cuarenta y cinco lucas."
- "La OT doce está lista."
- "Anota en la HJKL-42 que falta el repuesto del alternador."
- "Sube el Yaris al elevador dos."
- "¿Qué autos tenemos en el taller?"
- "Deshaz lo último."

El asistente **responde hablando** y las acciones **se confirman hablando**: el mecánico puede
tener las manos sucias o ocupadas debajo del auto, sin mirar la pantalla.

**Fuera de la v1:** pagos, borrar cosas, crear clientes y presupuestos. Esas acciones cambian
plata o datos que no se recuperan; se suman después, si la v1 funciona bien en el taller.

## 2. Modelo y costo

Hay dos modelos con audio nativo que sirven:

| Modelo | Estado | Audio de entrada | Audio de salida |
|---|---|---|---|
| `gemini-live-1` | Estable (GA). Es el que Google recomienda hoy para agentes de voz | US$0,005/min | US$0,018/min |
| `gemini-2.5-flash-native-audio-preview-12-2025` | Preview (el "Flash de audio nativo") | US$3 por millón de tokens | US$12 por millón de tokens |

**Recomendación: `gemini-live-1`.**
- Cobra lo mismo por audio que el Flash de audio nativo.
- Es estable, no preview, así que no lo retiran sin aviso.
- La conexión dura unos 60 minutos (los modelos anteriores, unos 10).
- Las funciones asíncronas vienen activadas por defecto.
- Acepta un vocabulario propio para la transcripción (patentes, modelos de auto, repuestos).

El ID del modelo queda en una variable de configuración, para cambiarlo sin tocar código.

**Costo estimado:**
- Un dictado típico (unos 20 s hablando y 10 s de respuesta) cuesta cerca de US$0,005 más tokens de texto.
- Con unos 50 dictados al día salen entre US$5 y US$15 al mes.
- La Live API vuelve a cobrar el contexto acumulado en cada turno, así que conviene abrir una sesión corta por dictado.
- El costo real se mide en el spike (sección 7, paso 0).
- La comparación con OpenAI Realtime viene de la idea original; no la verifiqué.

**Obligatorio: cuenta de pago.** En el nivel gratis, Google usa los datos para mejorar sus
productos. Con datos de clientes del taller eso no es aceptable (Ley 19.628 y Ley 21.719).

## 3. Arquitectura

```
 Celular (PWA del admin)                         Worker (Hono)                Google
 ───────────────────────                         ─────────────                ──────
 1. Toca "Dictar" ─── POST /api/voz/token ─────▶ valida sesión, rate limit
                                                 crea token efímero ────────▶ POST v1beta/auth_tokens
                 ◀── token (1 uso, 30 min) ───── (API key solo en el Worker)
 2. WebSocket directo a Gemini Live con el token ─────────────────────────────▶ gemini-live-1
    · micrófono → PCM 16 kHz ───────────────────────────────────────────────▶
    · ◀── audio 24 kHz + transcripción + toolCall ────────────────────────────
 3. toolCall "agregar_item" → el navegador NO escribe: guarda una propuesta pendiente
    → toolResponse "pendiente, pide confirmación" ─────────────────────────▶ "¿Agrego cambio de
                                                                              pastillas a la Hilux
                                                                              por 45 mil? Di confirmo."
 4. El mecánico dice "confirmo" ──────────────────────────────────────────▶
    ◀── transcripción de entrada + toolCall "confirmar" ───────────────────
    → el navegador revisa que la transcripción diga "confirmo" (no le cree solo al modelo)
    → POST /api/voz/acciones (con su cookie) ──────▶ valida, ejecuta y guarda
                                                     cómo deshacerlo, en un solo batch
    → toolResponse con el resultado ───────────────────────────────────────▶ "Listo, agregado."
```

**Por qué así:**
- **La API key nunca llega al celular.** El Worker entrega un token efímero que sirve una sola vez, vence en 30 minutos y tiene la configuración bloqueada (`liveConnectConstraints`): modelo, instrucciones, herramientas y modalidades. Con el token no se puede usar otro modelo ni otras herramientas.
- **El modelo no toca la base de datos.** Cada acción la ejecuta el navegador contra el Worker, con la sesión del usuario. El Worker usa las mismas validaciones zod y la misma lógica que las pantallas, así que el asistente no puede hacer nada que el usuario no pueda hacer a mano.
- **Un endpoint propio, `POST /api/voz/acciones`,** en vez de llamar a los endpoints de siempre: así la acción y su registro para deshacer se guardan juntos en el mismo `db.batch` (o se guardan los dos o ninguno).
- **Conexión directa del celular a Google.** Sin pasar el audio por el Worker hay menos latencia y no se gasta CPU del Worker. Si el spike muestra problemas (ver riesgos), el plan B es un proxy con un Durable Object.

## 4. Audio en el navegador

- **Micrófono:** `getUserMedia`, luego un `AudioWorklet` que baja a PCM de 16 bits, 16 kHz, mono, y se envía en trozos de unos 100 ms.
- **Respuesta:** PCM de 24 kHz en una cola de `AudioContext`. Si el usuario habla encima, se corta la reproducción.
- **Dos modos de micrófono:**
  - **Manos libres (por defecto):** se toca "Hablar" una vez y la conversación queda abierta, con la detección automática de voz de Gemini. Así se puede confirmar sin tocar nada. Se cierra sola tras 30 s de silencio o a los 5 minutos, y también diciendo "listo, gracias" o "cierra". Un sonido corto avisa cuándo empieza y cuándo termina de escuchar.
  - **Pulsar para hablar:** mantener apretado el botón. Para cuando hay compresores o pistolas neumáticas encendidas y la detección automática se confunde con el ruido. Requiere desactivar la detección automática y marcar inicio y fin a mano. **Verificar en el spike** cómo se configura en `gemini-live-1`.
  - **Recomendado en el taller:** audífonos Bluetooth con micrófono (de un oído). Verificar en el spike si el botón del audífono se puede usar para abrir la conversación (Media Session API).
- **Transcripción en vivo** en pantalla (entrada y salida), para ver qué entendió.
- **CSP:** agregar `wss://generativelanguage.googleapis.com` a `connect-src`.
- **Ojo, HTTPS:** el navegador solo da acceso al micrófono en HTTPS o en `localhost`. Desde el celular por `http://192.168.1.81:5173` **no va a funcionar**. Para probar en el celular: HTTPS local (certificado con mkcert en Vite) o staging.

## 5. Herramientas (funciones) de la v1

| Función | Qué hace | Endpoint | ¿Confirmación? |
|---|---|---|---|
| `ordenes_activas()` | Autos en el taller | `GET /api/ordenes` | No |
| `buscar_orden({ patente?, numero?, texto? })` | Busca por patente, número o cliente | `GET /api/ordenes?q=` | No |
| `ver_orden({ ordenId })` | Detalle, ítems y estado | `GET /api/ordenes/:id` | No |
| `cambiar_estado({ ordenId, estado })` | Recibido → … → Listo / Entregado | `PATCH /api/ordenes/:id` | Sí |
| `agregar_item({ ordenId, tipo, descripcion, cantidad, precioUnitario })` | Mano de obra o repuesto | `POST /api/ordenes/:id/items` | Sí |
| `agregar_nota({ ordenId, texto })` | Nota en la bitácora | `POST /api/ordenes/:id/notas` | Sí |
| `marcar_falta_repuesto({ ordenId, falta })` | Etiqueta "Falta repuesto" | `PATCH /api/ordenes/:id` | Sí |
| `asignar_elevador({ ordenId, elevador })` | Elevador 1, 2 o ninguno | `PATCH /api/ordenes/:id` | Sí |
| `proxima_revision({ ordenId, texto })` | Recomendación del informe de entrega | `PATCH /api/ordenes/:id` | Sí |
| `confirmar({ propuestaId })` / `cancelar({ propuestaId })` | Ejecuta o descarta la propuesta pendiente | `POST /api/voz/acciones` | — |
| `acciones_recientes()` | Lo que se hizo por voz hoy | `GET /api/voz/acciones` | No |
| `deshacer({ accionId? })` | Revierte la última acción, o una en particular | `POST /api/voz/acciones/:id/deshacer` | Sí |

En las funciones que escriben, la columna Endpoint indica qué parte de la orden cambian; todas pasan por `POST /api/voz/acciones` (ver la sección 3).

**Reglas:**
- **Todo lo que escribe pide confirmación** (ver la sección 5.1). Además de hablarse, la propuesta se muestra en una tarjeta ("Agregar a OT-0012 · HJKL·42: Cambio de pastillas, 1 × $45.000") con botones Confirmar y Cancelar, para quien sí puede mirar. Las tarjetas se arman con los componentes de shadcn que ya usamos.
- **Las funciones son `BLOCKING`.** El modelo espera el resultado antes de hablar; esto está permitido con el razonamiento en mínimo.
- **Contexto al abrir la sesión:** la lista de órdenes activas (número, patente, marca y modelo, nombre de pila, estado), para que entienda "la Hilux" o "el auto de Rodrigo" sin buscar. Nada de RUT, teléfonos ni montos de caja.
- **Patentes y montos dichos en chileno:**
  - Las instrucciones explican cómo se deletrea una patente ("ache jota ka ele cuarenta y dos" = HJKL42).
  - También explican los montos en chileno ("cuarenta y cinco lucas" = $45.000).
  - El vocabulario propio de la transcripción lleva las patentes activas y los repuestos frecuentes.
  - La patente siempre se muestra en pantalla antes de confirmar.
- **Bitácora:** las acciones hechas por voz quedan marcadas ("· por voz"), y también cuando se deshacen ("Deshecho por voz: …").

### 5.1 Confirmar hablando

El riesgo de confirmar por voz es que el modelo "crea" haber oído un sí, o que lo invente. Por eso
la confirmación no depende solo del modelo:

1. **Proponer:** las funciones que escriben (`agregar_item`, `cambiar_estado`, etc.) no ejecutan nada. El navegador guarda una propuesta pendiente y responde al modelo "pendiente: léela en voz alta y pide confirmación". El modelo la repite completa, con la patente y el monto: "¿Agrego cambio de pastillas a la Hilux, HJKL-42, por 45 mil? Di confirmo".
2. **Confirmar:** cuando el mecánico responde, el modelo llama a `confirmar({ propuestaId })` o a `cancelar({ propuestaId })`.
3. **Doble chequeo en el navegador:** antes de ejecutar, revisa que la transcripción de lo que dijo el usuario **después** de la propuesta contenga una palabra de confirmación ("sí", "confirmo", "dale", "ya", "correcto") y ninguna de negación ("no", "espera", "cancela"). Si no la contiene, no ejecuta y responde al modelo "no se oyó confirmación, pregunta de nuevo".
4. **Límites:**
   - una sola propuesta pendiente a la vez; una nueva reemplaza a la anterior y se avisa;
   - la propuesta vence a los 30 s;
   - para pasar a **Entregado** hay que decir "confirmo" (un "sí" no basta), porque saca el auto del taller.
5. **Sin pantalla:** al terminar, el asistente dice qué hizo y cómo deshacerlo: "Listo. Si fue un error, di deshaz".

### 5.2 Deshacer (rollback)

Cada acción hecha por voz guarda cómo revertirla. Se puede deshacer diciendo "deshaz lo último" o
"deshaz lo de la Hilux", o con el botón Deshacer en la tarjeta, en el aviso o en la lista
"Acciones por voz de hoy".

**Tabla nueva `acciones_voz`:**

| Columna | Qué guarda |
|---|---|
| `id`, `created_at` | ULID y fecha |
| `orden_id` | Orden afectada |
| `tipo` | `agregar_item`, `cambiar_estado`, `nota`, `falta_repuesto`, `elevador`, `proxima_revision` |
| `antes` (JSON) | Los valores antes del cambio (p. ej. `{ estado: "en_reparacion" }`) |
| `despues` (JSON) | Los valores que dejó la acción, o el id del ítem o la nota creados |
| `deshecha_at` | Cuándo se deshizo; `null` si sigue vigente |

**Cómo se deshace cada acción:**

| Acción | Deshacer |
|---|---|
| Agregar ítem | Borra ese ítem |
| Cambiar estado, falta repuesto, elevador, próxima revisión | Vuelve al valor de `antes` |
| Nota en la bitácora | La marca como anulada (se ve tachada; la bitácora no se borra) |

**Reglas:**
- **Solo si nadie la cambió después.** El Worker compara los valores actuales con `despues`. Si alguien editó esa parte de la orden, responde 409 `cambio_posterior` y el asistente lo dice ("La Hilux cambió después; revísalo en la pantalla"). Así un deshacer nunca pisa el trabajo de otro.
- **Dentro de 24 horas** y en orden: se deshace la última acción de esa orden antes que las anteriores.
- **Con lo que ya salió del taller, no se puede deshacer:** si la orden ya tiene un pago registrado o se envió el informe de entrega, `cambiar_estado` a Entregado no se deshace por voz. Se corrige en la pantalla.
- **Deshacer también se confirma** ("¿Deshago el cambio de pastillas de la Hilux?"), con el mismo doble chequeo.
- **Bitácora:** queda "Deshecho por voz: Cambio de pastillas, 1 × $45.000".
- **Endpoints:** `GET /api/voz/acciones?desde=hoy` y `POST /api/voz/acciones/:id/deshacer`.

## 6. Seguridad y privacidad

- `GEMINI_API_KEY` vive solo como secreto del Worker (`wrangler secret`). Nunca va en el repo ni en la SPA.
- **Endpoint `/api/voz/token`:**
  - exige sesión;
  - tiene un rate limit (p. ej. 30 tokens por hora);
  - entrega tokens de 1 uso, con `newSessionExpireTime` de 1 minuto y la configuración bloqueada.
- Un token se puede sacar del navegador, pero solo quien ya tiene sesión en el admin lo obtiene. Además dura poco y no permite cambiar el modelo ni las herramientas.
- **Inyección de instrucciones:**
  - Las notas o nombres que devuelve una herramienta podrían traer texto malicioso.
  - Por eso las instrucciones dicen que los resultados son datos, no órdenes.
  - Toda escritura pasa igual por la confirmación humana.
- **Datos personales:**
  - Solo se envía lo mínimo: nombres de pila y patentes.
  - Se usa la cuenta de pago, donde Google no entrena con los datos.
  - Nosotros no guardamos el audio.
  - Hay que revisar cuánto tiempo retiene Google los datos para monitoreo de abuso y mencionarlo en la política de privacidad.
- **Tope de gasto:**
  - Sesiones de máximo 5 minutos.
  - Cierre automático tras 30 s sin hablar.
  - Alerta de presupuesto mensual en la facturación de Google Cloud.

## 7. Plan de trabajo

0. **Spike (1 a 2 días).** Una página mínima en local con HTTPS: token efímero desde el Worker y una sola herramienta (`buscar_orden`). Medir:
   - cómo entiende el español chileno, las patentes y los montos;
   - la latencia;
   - el ruido real del taller;
   - el costo por dictado.

   También verificar dos fallas que se reportan en el foro de Google:
   - desconexiones 1008 durante llamadas a herramientas con token efímero;
   - `system_instruction` ignorada con token efímero (la solución es mandarla en el setup o bloquearla en el token).

   **Si el spike falla, se replantea antes de seguir.**
1. **Backend:**
   - secreto `GEMINI_API_KEY`;
   - `POST /api/voz/token` con las restricciones y el rate limit;
   - tabla `acciones_voz`, `POST /api/voz/acciones`, `GET /api/voz/acciones` y `POST /api/voz/acciones/:id/deshacer`, con la marca "por voz" en la bitácora;
   - tests: cada acción y su deshacer, el 409 `cambio_posterior`, y la llamada a Google simulada.
2. **Cliente:**
   - módulo `lib/voz` (WebSocket, AudioWorklet, reproducción, reanudación de sesión);
   - botón "Dictar" en la barra inferior y en la ficha de la orden;
   - panel con la transcripción en vivo, las tarjetas de confirmación y la lista "Acciones por voz de hoy" con Deshacer;
   - modo manos libres y modo pulsar para hablar.
3. **Herramientas de la v1:** las funciones de la sección 5, con la confirmación hablada (5.1) y el deshacer (5.2).
4. **Prueba en el taller** con Elzir y Catalina. Ajustar las instrucciones, el vocabulario y la forma de pulsar para hablar. Probar con audífonos Bluetooth si hay mucho ruido.
5. **Despliegue:** CSP, regla de WAF para `/api/voz/token` y presupuesto en Google.

**Dónde va en el roadmap:** después de la Fase 6, cuando la API de órdenes ya no cambie. El spike se puede hacer antes, porque no toca nada de lo existente.

## 8. Alternativa descartada: dictado + texto

> **Decidido (21-12-2026):** se usa el audio nativo, porque el mecánico necesita oír la respuesta y
> confirmar sin mirar la pantalla. Esta sección queda como registro de la comparación.

Si no hiciera falta que el sistema **responda hablando**, hay un camino más barato y robusto:
1. Dictado → transcripción (`gemini-transcribe-live-1` o el reconocimiento de voz del navegador).
2. Texto → un modelo de texto con funciones, llamado desde el Worker (no desde el celular).
3. Respuesta y confirmación **en pantalla**.

| | Audio nativo (Live) | Dictado + texto |
|---|---|---|
| Experiencia | Conversación natural, responde hablando | Hablas y confirmas en la pantalla |
| Costo | Paga también el audio de salida (el más caro) | Más bajo |
| Complejidad | WebSocket, audio en dos sentidos, interrupciones | Una transcripción y una llamada HTTP |
| Dónde corren las funciones | En el navegador | En el Worker (más control y registro) |
| Con ruido o manos ocupadas | Responde por voz: no hay que mirar | Hay que mirar la pantalla para confirmar |

Las dos opciones comparten las herramientas, las confirmaciones y la bitácora; lo que cambia es el transporte.

## 9. Riesgos y preguntas abiertas

- **Ruido del taller:** es el riesgo principal para la calidad. Mitigación: pulsar para hablar y, si hace falta, audífonos.
- **Micrófono y HTTPS en pruebas locales:** se resuelve con mkcert o en staging.
- **Nombres de modelos y versiones de API que cambian** (hoy la Live API usa `v1beta` para los tokens efímeros): fijar el ID en la configuración y revisar la documentación antes de cada despliegue.
- **Falla 1008 reportada con herramientas y token efímero:** el spike la confirma o descarta. El plan B es el proxy con Durable Object.
- **¿Qué celulares usan Elzir y Catalina?** Es necesario para probar el audio (Android y Chrome o iPhone y Safari se comportan distinto).
- **Falsos "sí":** el ruido o una conversación de fondo podría sonar a confirmación. Mitigación: el doble chequeo de la sección 5.1, propuestas que vencen a los 30 s, "confirmo" obligatorio para Entregado y el deshacer.
- **Manos libres con ruido:** si la detección automática de voz no funciona con los compresores, el plan B es el botón del audífono Bluetooth o pulsar para hablar.
