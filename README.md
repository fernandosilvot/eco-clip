# Eco-clip

**Convierte una charla de meetup (slides + audio o video) en clips verticales con subtítulos, un carrusel y un mini-sitio, con la marca de las propias slides.**

- **App en vivo:** https://eco-clip.amplify.app (AWS Amplify Gen 3, plan Basic, `us-east-1`)
- **Video:** próximamente
- Concurso AWS **Amplify Your Ideas** · categoría **#personal-expression** · licencia [MIT](LICENSE)

![Fotograma de un clip de Eco-clip renderizado con HyperFrames en AWS Lambda: sin video de fondo (izquierda) y con el video de la charla (derecha)](docs/evidencia/render-lambda-fotograma-solo-vs-video.png)

*Fotograma real de un clip de la charla de la demo renderizado en Lambda (medición en [`docs/medicion-render.md`](docs/medicion-render.md)).*

## El problema

En un meetup, alguien prepara durante semanas una charla de 30 minutos, la da una vez frente a 40 personas y queda en un video de YouTube que nadie vuelve a ver. Lo que sí circula son los clips de 30 segundos, pero hacerlos a mano (cortar, subtitular, poner las slides en el momento justo) lleva horas que quien dio la charla no tiene. Eco-clip hace ese trabajo a partir de lo que ya existe: el PDF de las slides y la grabación.

## Qué hace

| Salida | Qué es |
| --- | --- |
| **Clips verticales 9:16** | Subtítulos palabra por palabra y **slide-sync**: cada bullet aparece en el momento exacto en que se pronuncia |
| **Carrusel** | Las ideas clave de la charla en tarjetas para LinkedIn o Instagram |
| **Mini-sitio** | Página pública `/t/<slug>` con los clips y el carrusel, con los colores y fuentes de la charla |

### Qué puede probar cualquiera, sin clave

| Ruta | Qué muestra |
| --- | --- |
| [`/`](https://eco-clip.amplify.app) | Charla real procesada: *Cómo construir un agente que consume cualquier API* (Matías Santoro y Mateo Fernández). Reproductor con slide-sync en el navegador, 3 clips MP4 y de dónde sale cada dato (Transcribe, modelo, validación) |
| [`/t/charla-agentcore`](https://eco-clip.amplify.app/t/charla-agentcore) | El mini-sitio de esa charla |
| [`/costs`](https://eco-clip.amplify.app/costs) | Costo por charla y por mes con cuatro combinaciones de modelos |
| [`/health`](https://eco-clip.amplify.app/health), [`/api/health`](https://eco-clip.amplify.app/api/health) | Estado del servicio. El chequeo profundo contra Bedrock (`?deep=1`) pide una clave y sin ella responde 403 |

`/t/charla-demo` también existe: es una charla sintética de ejemplo armada en código (`lib/demo.ts`), útil para probar el validador. La demo de referencia es `charla-agentcore`.

### Qué requiere la clave del equipo

**`/nueva`**: carga de una charla nueva (video o audio, PDF de las slides y datos de quienes presentan) y página de estado `/estado/<talkId>`. Pide la clave del equipo porque cada charla cuesta Transcribe, Bedrock y render en nuestra cuenta. Los archivos suben directo a S3 con URLs firmadas: no pasan por Next.js, que en Amplify corta a los 60 s. Hoy esta pantalla está en la rama `dev` y llega a producción con el próximo merge a `main`; mientras el pipeline no esté desplegado, la carga guarda los archivos y el manifiesto pero nadie los procesa (ver el estado).

## Estado honesto (25-12-2026)

Evidencia de cada fila en [`docs/estado-actual.md`](docs/estado-actual.md) y [`docs/tablero.md`](docs/tablero.md).

| Pieza | Estado | Detalle |
| --- | --- | --- |
| Web Next.js en Amplify Gen 3 (`production`) | **EN VIVO** | https://eco-clip.amplify.app desde el 25-12. Un workflow de GitHub Actions revisa cada 6 h `/`, `/t/charla-agentcore`, `/costs`, `/health` y `/api/health`, y abre un issue si algo falla, hasta el 1-03-2027 ([`.github/workflows/vigilancia-produccion.yml`](.github/workflows/vigilancia-produccion.yml)) |
| Integraciones de Amplify: S3 (`media`) y Bedrock (`writer`) | **EN VIVO** | En `preview` y `production`, sin claves: el rol Scoped de la app solo recibe lo que dan las integraciones. `/api/health?deep=1` responde `ok` con Nova 2 Lite |
| Render de clips con HyperFrames en Lambda | **DESPLEGADO Y PROBADO** | Stack `eco-clip-render`: clip de prueba de 39,4 s en 43 s por 0,0045 USD (22-12) |
| Demo con una charla real | **EN VIVO** | La transcripción y el slide-sync salieron de Transcribe y Nova 2 Lite; los 3 clips de la home vienen de un prototipo local con FFmpeg, todavía no del pipeline |
| Carga con clave (`/nueva`, `/api/jobs`) | **IMPLEMENTADO, EN `dev`** | Fusionado en `dev` (PR #16); llega a `production` con el próximo merge a `main` |
| Pipeline de Step Functions (Transcribe → slide-sync → render) | **IMPLEMENTADO SIN DESPLEGAR** | Código en [`pipeline/`](pipeline/README.md); el CDK que lo despliega y conecta el render está en PRs abiertos |
| Lectura de slides con visión y `brand.json` automático, carrusel en PDF | **PENDIENTE** | Hoy slides, bullets y marca van en el manifiesto y el carrusel es texto |
| AWS Budget de 10 USD con alerta | **PENDIENTE** | No existe todavía en la cuenta |
| Login y base de datos | **NO SE USA** | La demo es pública y lee JSON estático; la carga se protege con una clave del equipo. No hay backend Postgres ni auth |

## Arquitectura

![Arquitectura objetivo de Eco-clip](docs/arquitectura/objetivo.png)

*Arquitectura objetivo. Diferencias con lo desplegado: el pipeline (EventBridge, Step Functions, Lambda de slide-sync) aún no está en la cuenta, el Budget no existe y el "Backend Amplify Postgres + auth" del diagrama se descartó (la app no lo necesita). Vista actual y diagramas en texto en [`docs/arquitectura.md`](docs/arquitectura.md).*

| Servicio | Qué hace en Eco-clip |
| --- | --- |
| **AWS Amplify Gen 3** (Hosting, plan Basic) | Sirve la app Next.js 16. `main` despliega `production` y cada PR tiene su URL de `preview` |
| **Integración S3 de Amplify** | La web firma las URLs de subida y escribe `jobs/<talkId>/manifest.json`; lee el estado y la charla procesada |
| **Integración Bedrock de Amplify** | La web llama a Bedrock (chequeo de salud) sin claves |
| **Amazon S3** | Bucket `eco-clip-media-<cuenta>` con `raw/`, `jobs/`, `transcripts/`, `talks/` y `renders/`, con vencimiento por prefijo |
| **AWS Step Functions** | Orquesta el trabajo: valida el manifiesto, transcribe, sincroniza y renderiza, y escribe `status.json` (RUNNING → DONE / FAILED) |
| **Amazon Transcribe** | Transcripción con tiempo por palabra y un vocabulario armado con las palabras de las slides |
| **Amazon Bedrock** (Converse API) | Propone en qué palabra empieza cada bullet. Un modelo por tarea con `modelFor()` ([`lib/models.ts`](lib/models.ts)) |
| **AWS Lambda + HyperFrames** | Render de los clips 1080×1920 a partir de HTML, en trozos paralelos |

**El modelo propone, el código decide.** Bedrock devuelve un mapa bullet → palabra, pero ese JSON nunca se usa directo: [`lib/slidesync.ts`](lib/slidesync.ts) lo valida (un índice por bullet, mismo orden e ids, índices dentro del rango y monótonos) y, si falla, reparte los bullets por tiempo de forma determinista. La charla de la demo registra el resultado en `meta.slidesync`. El render y la transcripción nunca corren en rutas de Next.js: la web solo escribe un manifiesto en S3 y lee `status.json`.

### Modelos

Las variables `BEDROCK_MODEL_ID_SCRIPT`, `BEDROCK_MODEL_ID_SLIDESYNC` y `BEDROCK_MODEL_ID_CHEAP` eligen el modelo de cada tarea (fallback: `BEDROCK_MODEL_ID`). En Amplify están en **`us.amazon.nova-2-lite-v1:0`**, que generó el slide-sync de la demo. Si no hay ninguna variable, el código usa los valores por defecto de `lib/models.ts`: Nova 2 Lite para guion y tareas baratas y Ergo 1.0 para slide-sync (Ergo solo lee texto). Claude Sonnet 5.5 / Haiku 5.5 y GPT-5.5 siguen sin acceso en nuestra cuenta (son de Marketplace). Detalle de la medición en [`docs/mediciones-modelos.md`](docs/mediciones-modelos.md).

## Costos

Calculados en [`lib/costs.ts`](lib/costs.ts) y visibles en `/costs`. Supuesto: charla de 45 min, 8 clips de 30 s, reel de 60 s, carrusel y mini-sitio, `us-east-1`, precios del 14-12-2026.

| Concepto | USD por charla |
| --- | --- |
| Amplify Hosting (plan Basic) | 0 |
| Transcribe (45 min × 0,006) | 0,27 |
| Render en Lambda: 8 clips con video **medidos** (0,083) + reel **estimado** (0,08) | 0,163 |
| Step Functions + S3 | 0,021 |
| Bedrock con Nova 2 Lite (70k + 12k tokens de guion y slide-sync, 20k + 4k de tareas cortas) | 0,074 |
| **Total con Nova 2 Lite** | **≈ 0,53** |

| Modelos | Por charla | 50 charlas al mes |
| --- | --- | --- |
| Nova 2 Lite (configuración actual) | ≈ 0,53 USD | ≈ 26 USD |
| Ergo 1.0 | ≈ 0,61 USD | ≈ 30 USD |
| Ergo 1.0 + Haiku 5.5 | ≈ 0,57 USD | ≈ 29 USD |
| Sonnet 5.5 + Haiku 5.5 | ≈ 0,72 USD | ≈ 36 USD |

Un mes sin cargas cuesta menos de 1 USD (solo el almacenamiento en S3). El costo de los clips sale de la medición del 21-12 ([`docs/medicion-render.md`](docs/medicion-render.md)): sin video de fondo bajan a 0,023 USD los 8. No están medidos el reel, una charla de 45 minutos real, CloudWatch Logs ni la transferencia. Bedrock y Transcribe se facturan por uso.

## Cómo correrlo

### 1. Web local, sin AWS

La demo, el mini-sitio y `/costs` leen JSON estático (`data/charla-agentcore.json`) y los MP4 de `public/media/`: no hacen falta credenciales.

```bash
# Requisito: Node.js 24+
npm ci
npm test        # 41 tests: validador de slide-sync, manifiesto, clave, estado, salud
npm run dev     # http://localhost:3000
npm run build   # build de producción
```

Sin AWS, el formulario de `/nueva` se ve pero al enviar responde que la carga está deshabilitada (falta el secreto `UPLOAD_KEY`), y `/api/health` funciona en su modo rápido.

### 2. La parte con AWS (Amplify Gen 3)

Requisitos: cuenta de AWS, región **`us-east-1`**, AWS CLI **2.43 o superior** (trae `aws amplifygen3`) y permisos para crear la app.

```bash
aws login
aws amplifygen3 create --name eco-clip --region us-east-1

# Integraciones sin claves (la de S3 define BUCKET_NAME y BUCKET_REGION)
aws amplifygen3 integration connect s3 --name media --id <bucket> -e preview
aws amplifygen3 integration connect bedrock --name writer -e preview

# Modelo por tarea
aws amplifygen3 var set BEDROCK_MODEL_ID_SCRIPT us.amazon.nova-2-lite-v1:0 -e preview
aws amplifygen3 var set BEDROCK_MODEL_ID_SLIDESYNC us.amazon.ergo-1.0 -e preview
aws amplifygen3 var set BEDROCK_MODEL_ID_CHEAP us.amazon.nova-2-lite-v1:0 -e preview

# Secretos: siempre con --secret, nunca en .env commiteado ni en NEXT_PUBLIC_
aws amplifygen3 var set UPLOAD_KEY --secret -e preview        # clave de /nueva
aws amplifygen3 var set HEALTH_DEEP_KEY --secret -e preview   # clave de /api/health?deep=1

aws amplifygen3 deploy -e preview
```

El build lo define [`amplify.jsonc`](amplify.jsonc). Para trabajar en local contra AWS, copiar `.env.example` a `.env.local` (no se commitea). `npm run day1` prueba los modelos desde la CLI y **llama a Bedrock** (costo por uso).

### 3. Pipeline y render

- **Pipeline (Step Functions, Lambda de slide-sync, regla de EventBridge):** [`pipeline/README.md`](pipeline/README.md). Se despliega con `npm run deploy:pipeline` y crea roles de IAM.
- **Render con HyperFrames en Lambda:** comando exacto en [`docs/estado-actual.md`](docs/estado-actual.md) (`hyperframes lambda deploy --stack-name eco-clip-render --region us-east-1 --video-arch x86_64 --memory 2048`, usa SAM CLI) y medición en [`docs/medicion-render.md`](docs/medicion-render.md). El generador de proyectos de clip es `render/build-clip-project.mjs`.

Ninguno de los dos es necesario para correr la web.

## Cómo usamos la skill de Amplify del Agent Toolkit

Las integraciones de S3 y Bedrock, las variables, la conexión con GitHub y el primer deploy de producción se hicieron con un agente (Claude Code) que cargó la skill `aws-amplify` antes de actuar y siguió sus reglas: verificar credenciales con `aws amplifygen3 app list`, `npm run build` antes de desplegar, revisar el cifrado del bucket y esperar el sí explícito antes de cambios de IAM o de `production`. El `create` de la app del 14-12 se hizo antes de instalar la skill, y lo decimos. Comandos, fechas y salidas en [`docs/agent-toolkit-proof.md`](docs/agent-toolkit-proof.md) y [`docs/evidencia/`](docs/evidencia/).

```bash
aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code --region us-east-1
aws agent-toolkit list-installed-skills
```

## Flujo de ramas

`main` = `production`, `dev` = rama de integración y cada PR contra `dev` tiene su URL de `preview`. Detalle en [`docs/flujo-ramas.md`](docs/flujo-ramas.md).

## Qué no hace

No reencuadra rostros, no publica directo en redes, no edita en línea de tiempo, no acepta PPTX (se pide PDF) y no dobla audio.

## Equipo

| Persona | País | Rol |
| --- | --- | --- |
| Fernando Silva ([@fernandosilvot](https://github.com/fernandosilvot)) | Chile | **Participante.** Web, Amplify y base del proyecto |
| Carla Florida ([@carlicode](https://github.com/carlicode)) | Bolivia | **Participante.** Procesamiento multimedia, IA y diseño del clip |
| Matías Santoro ([@MatiSantoro](https://github.com/MatiSantoro)) | Argentina | **Colaborador no inscrito** (infraestructura y pipeline). No participa del concurso ni recibe parte de ningún premio |

La charla de la demo es de Matías Santoro y Mateo Fernández, que autorizaron usar su voz, su imagen y sus redes. Más en [`docs/equipo.md`](docs/equipo.md).

## Licencia

[MIT](LICENSE). Cualquiera puede usar el código y contribuir.
