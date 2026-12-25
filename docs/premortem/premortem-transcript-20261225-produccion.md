# Premortem 3 de Eco-clip: decidir si se fusiona el #17 y `dev` pasa a producción

Fecha: 25-12-2026. Sigue al premortem de la carga (`premortem-transcript-20261225-carga.md`), que dejó dos condiciones para pasar a producción: (1) un `/probar` sin clave enlazado desde la home y (2) que `/estado` deje de enlazar a un `/t/<id>` que da 404.

## Qué se revisó

- Diff del PR #17 (`gh pr diff 17`): home, layout/Open Graph, `/probar` + `TrialStudio` + `lib/probar.ts` (con tests), lectura de PDF en el navegador, `/t/<slug>` con `talks/<slug>.json` desde S3 y el validador `lib/talk-shape.ts` (con tests).
- La preview con curl (https://pr-17-rohu--eco-clip.amplify.app): `/`, `/probar`, `/t/charla-agentcore`, `/costs`, `/health`, `/nueva`, `/arquitectura.png` y el MP4 c1 responden 200. `/t/no-existe` y `/t/abc123def` responden 404. `robots.txt` y `sitemap.xml` responden 404. El `og:title`, la descripción y la imagen están en el HTML.
- Producción hoy: `/` 200, `/probar` 404 (todavía es la versión vieja).
- `origin/main..origin/dev`: además del #17, pasan a producción el #16 (carga con clave), la guía de entrega, el README nuevo y la corrección de costos. `amplify.jsonc` separa los entornos `production` y `preview`.
- No se volvieron a correr los E2E 17/17 y 18/18 (el encargo los da por verificados).

## Cómo se cumplen las condiciones del premortem 2

| Condición | Estado |
| --- | --- |
| `/probar` sin clave enlazado desde la home | **Cumplida.** El primer botón de la home y el primer link del menú llevan a `/probar`. Funciona sin AWS y nada sale del navegador |
| `/estado` → `/t/<id>` sin 404 | **Cumplida en el código.** `/t/<slug>` lee `talks/<slug>.json` desde S3 y, si el JSON está mal o falta, da 404 en vez de romperse. En producción depende de que el entorno `production` tenga `BUCKET_NAME` |
| Home al estilo de los ganadores | **Cumplida en lo esencial.** Tiene historia, dos botones, antes → después con datos reales, "Cómo funciona" con etiquetas de lo que está vivo, diagrama, costo y repo |
| README sin contradicciones | Ya está en `dev` |

## Premisa

Es la semana del 22-02-2027. Eco-clip pasó el ship gate pero no ganó. Miramos atrás qué hizo daño **este** cambio.

## Riesgos nuevos que trae este cambio

1. **El entorno `production` no tiene la configuración de `preview`.** Los E2E se corrieron en la preview. `production` es otro entorno en `amplify.jsonc` y puede no tener la integración S3 (`BUCKET_NAME`/`BUCKET_REGION`), el secreto `UPLOAD_KEY` ni un rol con `s3:GetObject` sobre `talks/*`. Qué pasa en cada caso: sin bucket, `/t/<nuevo>` da 404 y `/nueva` responde 503 (no rompe a los jueces). Con bucket pero sin credenciales, `getTalkFromS3` lanza el error y cualquier `/t/<slug>` desconocido responde **500**. Una IA que pruebe una URL inventada vería un 500. **Señal:** después del deploy, `curl -o /dev/null -w '%{http_code}' https://eco-clip.amplify.app/t/abc123def` tiene que dar 404, no 500.
2. **La IA lee lo que la home describe y lo compara con lo que existe.** En "Arquitectura en AWS", el bullet "AWS Step Functions: orquesta el pipeline con reintentos" está en presente y no lleva marca. La aclaración está más arriba ("en construcción") y en el pie de la figura, pero el bullet suelto se puede citar como si ya funcionara. Es el mismo riesgo D del premortem 2, en chico.
3. **Lo que se ve al compartir el link y en la tarjeta del jurado es un diagrama.** `og:image` es `/arquitectura.png`. En Builder Center, LinkedIn o Slack, la vista previa del link muestra cajas y flechas, no el producto (un clip 9:16). Resta en "Creatividad y narrativa", la primera impresión fuera del sitio.

Riesgo menor, sin cambio pedido: `/health` dice "Versión local" en la preview y en producción. Se ve poco profesional si un juez llega por el menú "Estado".

## Veredicto

**APROBADO para fusionar #17 en `dev` y pasar `dev` → `main` (producción)**, con dos condiciones operativas y sin bloqueos de contenido:

- **C1 (antes de fusionar a `main`):** confirmar que el entorno `production` tiene `BUCKET_NAME`/`BUCKET_REGION` (integración S3) y el secreto `UPLOAD_KEY`, o aceptar a conciencia que la carga quede apagada en producción. El CLAUDE.md pide permiso explícito del usuario antes de tocar `production`.
- **C2 (después del deploy):** correr los mismos E2E (17 del sitio y 18 de la carga) contra https://eco-clip.amplify.app, y además verificar que `/t/abc123def` da 404. Si algo falla, se vuelve atrás con el redeploy del commit anterior de `main`.

Cambios pequeños que se recomiendan pero **no bloquean** (en el mismo PR o en el siguiente):

- `app/page.tsx`, sección "Arquitectura en AWS": `AWS Step Functions:</strong> orquesta el pipeline con reintentos.` → `AWS Step Functions:</strong> orquestará el pipeline con reintentos (en construcción).`
- `lib/talks-server.ts`: en el `catch`, devolver `null` (y dejar el error en el log con `console.error`) para cualquier error que no sea de configuración, así una falla de credenciales da 404 y no 500 a un visitante.
- `app/layout.tsx`: cambiar `openGraph.images` por un fotograma del clip 9:16 (por ejemplo, `docs/evidencia/render-lambda-fotograma-solo-vs-video.png` copiado a `public/og.png`, 1200×630).
- `app/robots.ts` y `app/sitemap.ts` mínimos, con `/`, `/probar`, `/t/charla-agentcore` y `/costs`, para que el sistema de puntuación con IA encuentre las rutas.

## Lo que sigue faltando para ganar (en orden)

1. **El pipeline de punta a punta:** una charla nueva que llegue a `DONE` y se vea en `/t/<id>` (el corte del 3-01 sigue en pie). Sin eso, no hay "momento ajá" ni en el video ni en el artículo.
2. **El video de la demo y el artículo en Builder Center.** Hoy son "próximamente" en la home. Son la mitad de "Creatividad y narrativa".
3. **Que la innovación técnica la cuenten y la desplieguen los inscritos** (Fernando y Carli), no Matías (riesgo E del premortem 2).
4. **Una prueba con IA ciega:** pedirle a un modelo que lea solo la URL de producción y conteste "¿qué puede hacer un usuario aquí?". Tiene que decir "probar con mis slides".
5. Budget de AWS y los detalles de `/health` ("Versión local").

## Nota de método

Es un premortem de puerta, corto, sobre un cambio acotado y ya verificado por E2E. Las razones se analizaron en un solo paso, sin un sub-agente por razón, porque el pedido era conciso y los riesgos de fondo (pipeline, narrativa, autoría) ya se trabajaron a fondo en los premortems 1 y 2.
