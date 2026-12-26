# Contratos compartidos

Los contratos fijan lo que una pieza entrega a otra. Cada uno indica su estado:

- **VIGENTE**: ya está en el código y lo cubren tests o datos reales. Cambiarlo es un cambio incompatible: se acuerda antes.
- **PROPUESTO**: borrador para acordar entre los integrantes que figuran como dueño y consumidor.

Región: `us-east-1` en todo. Los tiempos van en segundos (float) desde el inicio del archivo de audio.
Los identificadores (`talkId`) cumplen `^[a-z0-9-]{1,64}$`.

## 1. Estructura del bucket (VIGENTE)

Bucket: `eco-clip-media-<cuenta>` (hoy `eco-clip-media-730335553338`). Privado, sin acceso público.

| Prefijo | Quién escribe | Quién lee | Contenido |
| --- | --- | --- | --- |
| `raw/<talkId>/` | Frontend (carga) o integrante a mano | Transcribe, workers | Materiales originales: MP4, M4A, PDF |
| `jobs/<talkId>/manifest.json` | Frontend | State machine (EventBridge) | Contrato 2. **Subirlo inicia el pipeline** |
| `transcripts/<talkId>/transcribe.json` | Transcribe | Lambda slide-sync | Salida cruda de Amazon Transcribe |
| `talks/<talkId>.json` | Lambda slide-sync | Frontend | Contrato 4 |
| `talks/<talkId>.status.json` | State machine y Lambda | Frontend | Contrato 3 |
| `vocab/` | Procesamiento | Transcribe | Vocabularios personalizados |
| `renders/<talkId>/` | Worker de render (PROPUESTO) | Frontend | Contrato 6 |
| `deploy/` | `pipeline/deploy.sh` | CloudFormation | Artefactos de deploy |

Dueño: arquitectura (propuesta: Matías).

## 2. Manifiesto de trabajo (VIGENTE)

Tipo: `Manifest` en `pipeline/src/talk-builder.ts`. Ejemplo: `pipeline/examples/charla-agentcore.manifest.json`.

| Campo | Obligatorio | Regla |
| --- | --- | --- |
| `talkId` | Sí | `^[a-z0-9-]{1,64}$`. El archivo tiene que estar en `jobs/<talkId>/manifest.json` |
| `title`, `speaker`, `event` | Sí | Texto libre |
| `audioKey` | Sí | Empieza con `raw/`. Audio o video que Transcribe acepte |
| `slides[]` | Sí, al menos 1 | `{ id, title, bullets: [{ id, text }] }` en orden de la charla |
| `brand` | Sí | Forma de `Brand` (contrato 4) |
| `language` | No | Por defecto `es-US` |
| `vocabulary` | No | Nombre de un vocabulario de Transcribe en READY |
| `startAfter` | No | La charla empieza después de esta palabra |
| `corrections` | No | `[[["asian","core"], "AgentCore"], ...]` |
| `videoUrl`, `carousel` | No | Se copian al resultado |

Si el manifiesto no cumple, la state machine termina en `ManifiestoInvalido` sin gastar.

**Ampliación PROPUESTA** (acordar Fernando + Matías + Carli) para el material de dos dispositivos:

```json
{
  "sources": [
    { "role": "presenter", "key": "raw/<talkId>/celular.mp4", "device": "phone" },
    { "role": "screen",    "key": "raw/<talkId>/compu.mp4",   "device": "laptop" }
  ],
  "slidesPdfKey": "raw/<talkId>/slides.pdf",
  "audioFrom": "presenter",
  "scenario": "separado"
}
```

`scenario`: `"separado"` (presentador y slides en archivos distintos) o `"slides-visibles"` (el presentador aparece con las slides detrás).
Mientras no se acuerde, `audioKey` sigue siendo obligatorio y alcanza para el pipeline actual.

**Campos PROPUESTOS que ya escribe la pantalla de carga** (`/nueva`, validados por `validateManifest` en `lib/manifest.ts`). El pipeline actual los ignora:

```json
{
  "slidesPdfKey": "raw/<talkId>/slides.pdf",
  "speakers": [{ "name": "Ana", "handle": "@ana", "imageKey": "raw/<talkId>/ana.png" }],
  "outro": { "text": "Sígueme para la próxima", "seconds": 4 }
}
```

Reglas: hasta 3 `speakers` con `name` no vacío (`speaker` = sus nombres unidos), fotos PNG/JPG/WebP en `raw/<talkId>/`, `outro.seconds` entre 0 (excluido) y 30. Los ids de la carga son `s1`, `s1b1`, `s1b2`… El manifiesto se escribe con `If-None-Match: *`: un segundo envío no vuelve a iniciar el pipeline.

## 3. Estado del trabajo (VIGENTE)

`talks/<talkId>.status.json`:

```json
{ "talkId": "charla-agentcore", "status": "RUNNING", "step": "transcribe", "execution": "<nombre>", "startedAt": "<ISO>" }
{ "talkId": "charla-agentcore", "status": "DONE", "talkKey": "talks/charla-agentcore.json", "finishedAt": "<ISO>" }
{ "talkId": "charla-agentcore", "status": "FAILED", "error": "<código>", "cause": "<detalle>", "execution": "<nombre>" }
```

El frontend consulta este archivo y no la API de Step Functions.
**PROPUESTO**: agregar `step` con los valores `transcribe | slidesync | render | done`, y el estado `TIMED_OUT` (hoy un timeout deja el estado en RUNNING).

## 4. Resultado de la charla: `Talk` (VIGENTE)

Tipo: `Talk` en `lib/demo.ts`. Ejemplo real: `data/charla-agentcore.json`. Es lo que leen `/` y `/t/[slug]`.

| Campo | Contenido |
| --- | --- |
| `slug` | Igual a `talkId` |
| `title`, `speaker`, `event` | Del manifiesto |
| `brand` | `{ name, colors: { bg, fg, accent, muted }, fonts: { heading, body }, radius }` (colores en hex) |
| `slides[]` | `{ id, title, bullets: [{ slideId, bulletId, text }] }` |
| `slideStarts[]` | `{ slideId, at }` |
| `words[]` | `{ text, start, end }`: transcripción con puntuación pegada y correcciones aplicadas |
| `cues[]` | `{ slideId, bulletId, text, at, wordIndex, source: "model" \| "fallback" }` |
| `clips[]` | `{ id, title, hook, start, end, file? }`: `file` es la URL del MP4 cuando existe |
| `carousel[]` | Textos de cada tarjeta |
| `videoUrl?`, `audioUrl?` | Medios originales para el reproductor |
| `meta` | `source`, `transcribe { language, vocabulary, corrections }`, `slidesync { model, latencyMs, inputTokens, outputTokens, validationErrors[], source }`, `builtAt` |

Garantías que da el productor (`buildTalk` + `lib/slidesync.ts`):
- `cues` tiene un elemento por bullet, en orden, con `wordIndex` dentro de `words` y `at` monótono no decreciente.
- Si la propuesta del modelo pasa `validate()`, todos los cues son `source: "model"`. Si no, **solo los bullets malos** pasan a `source: "fallback"` (reparto proporcional entre sus vecinos válidos) y el resto se respeta; `meta.slidesync.validationErrors` lista cada problema. Sin ningún bullet válido, o sin respuesta del modelo, todos son `fallback`.
- `meta.slidesync.source` es `"model"` si al menos un cue lo ubicó el modelo y `"fallback"` si ninguno. *(Cambio del 15-12-2026: antes bastaba un error para que todo fuera `fallback`.)*
- `clips` dura entre 8 y 90 s.

## 5. Slide-sync (VIGENTE)

Funciones en `lib/slidesync.ts`: `wordsFromTranscribe`, `validate`, `resolveCues`.

- Entrada al modelo: bullets en orden y palabras numeradas (`buildPrompt` en `pipeline/src/talk-builder.ts`).
- Respuesta esperada: arreglo JSON de `{ slideId, bulletId, wordIndexStart, wordIndexEnd }`.
- `validate()` rechaza: bullets faltantes o de más, índices fuera de rango, `wordIndexStart` que no crece. `resolveCues()` lo usa como camino rápido; si falla, `repair()` conserva por bullet lo que está bien (índice entero, en rango y dentro de la subsecuencia en orden más larga) y reparte el resto.
- Llamada a Bedrock: `inferenceConfigFor(modelId, maxTokens)` de `lib/models.ts`. Los modelos que razonan (Ergo, Claude 5.5, GPT-5.5) rechazan `temperature` y necesitan un techo de salida alto (`REASONING_MAX_TOKENS`).
- Modelo: siempre con `modelFor("slidesync")` de `lib/models.ts`. Nunca un ID escrito a mano.
- Para leer el texto de la respuesta: `textFrom()` de `lib/bedrock.ts` (los modelos que razonan no lo ponen en `content[0]`).

Dueño propuesto: Carli. Consumidor: Matías (Lambda) y Fernando (vista).

## 6. Render de clips (PROPUESTO)

Entrada al worker de render (una invocación por clip, para usar Map con `MaxConcurrency`):

```json
{
  "talkKey": "talks/<talkId>.json",
  "clipId": "c1",
  "videoKey": "raw/<talkId>/compu.mp4",
  "slideImagesPrefix": "raw/<talkId>/slides/",
  "format": "vertical-9x16",
  "outputKey": "renders/<talkId>/<clipId>.mp4"
}
```

Salida:

```json
{ "clipId": "c1", "outputKey": "renders/<talkId>/c1.mp4", "durationS": 39.4, "renderMs": 51000, "engine": "hyperframes", "status": "SUCCEEDED" }
```

Reglas: el motor es HyperFrames. El render nunca corre en una ruta de Next.js. El worker es idempotente: si `outputKey` ya existe con el mismo `talkKey`, devuelve `SUCCEEDED` sin volver a renderizar.
Después de renderizar, el pipeline actualiza `clips[].file` en `talks/<talkId>.json`.

Dueños propuestos: Carli (worker), Matías (paso en la state machine), Fernando (vista).

## 7. Costos (PROPUESTO)

Para que `/costs` muestre datos medidos y no solo estimados. Archivo: `talks/<talkId>.costs.json`.

```json
{
  "talkId": "charla-agentcore",
  "measuredAt": "<ISO>",
  "items": [
    { "service": "transcribe", "unit": "minutos", "qty": 2.0, "usd": 0.048, "source": "calculado" },
    { "service": "bedrock", "model": "us.amazon.nova-2-lite-v1:0", "inputTokens": 1383, "outputTokens": 240, "usd": 0.0011, "source": "calculado" }
  ],
  "assumptions": ["Valores de ejemplo", "Transcribe a 0,024 USD/min, precio de lista a confirmar", "Bedrock con los precios de lib/models.ts", "Sin capa gratuita"]
}
```

`docs/plan.md` registra unos 0,01 USD para la prueba real de 2 min. La diferencia con el precio de lista es justamente lo que tiene que aclarar la medición.

`source`: `"medido"` (de Cost Explorer o métricas del servicio) o `"calculado"` (uso × precio de `lib/models.ts`). Toda estimación lleva sus supuestos.

## 8. Material de prueba (PROPUESTO)

Cuando llegue el material, se registra en `docs/material-prueba.md` con una fila por archivo:

| Campo | Ejemplo |
| --- | --- |
| Archivo | `compu.mp4` |
| Dispositivo | computadora / celular |
| Escenario | `separado` o `slides-visibles` (confirmar al recibirlo) |
| Duración, resolución, códec de audio | 31:20, 1920x1080, AAC 48 kHz |
| Ubicación | `raw/<talkId>/compu.mp4` (fuera de Git) |
| Presentación de origen | `slides.pdf`, sha256 |
| Autorización | Quiénes aparecen y aceptaron el uso |

Los videos no van a Git. En `tests/fixtures/` solo entran recortes chicos (menos de 1 MB) o transcripciones ya hechas.

## 9. YouTube (experimento, fuera del MVP)

El recorrido principal es la carga de MP4 y PDF. YouTube es un experimento separado, a cargo de Carli según la propuesta.
- **Reproducir** un video con el reproductor embebido de YouTube es un uso permitido.
- **Procesar** el contenido (descargar el audio para transcribirlo) requiere un mecanismo autorizado: por ejemplo, que la persona dueña del video lo suba ella misma, o la API de YouTube con su consentimiento sobre su propio contenido. No se usan herramientas que eludan los controles de acceso.
- Si no hay un mecanismo autorizado, el resultado del experimento es "no viable" y se documenta. La carga directa sigue siendo la alternativa.
