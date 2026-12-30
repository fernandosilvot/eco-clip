# Pipeline de Eco-clip (Step Functions)

```
s3://eco-clip-media-<cuenta>/
  raw/<talkId>/audio.m4a            ← el audio (o video) de la charla
  jobs/<talkId>/manifest.json       ← al subirlo arranca todo (EventBridge)
        │
        ▼
  Step Functions "eco-clip-pipeline" (Standard, JSONata)
    LeerManifiesto → ValidarManifiesto → MarcarEnProceso
    → Transcribir (SDK directo, sin Lambda) → Esperar 20 s ⇄ ConsultarTranscripcion
    → CorregirTranscripcion (Lambda: Bedrock propone, el código valida; si falla, sigue con la de Transcribe)
    → SlideSync (Lambda: Bedrock Converse propone, el validador decide)
    → Map por clip: PrepararClip (Lambda) → RenderizarClip (state machine de HyperFrames) → CopiarClip
    → PublicarClips → MarcarListo → Listo
                       · cualquier error → GuardarError → Fallo
        │
        ▼
  transcripts/<talkId>/transcribe.json   (Transcribe, no se modifica)
  transcripts/<talkId>/corrected.json    (misma forma, corregida; la que lee SlideSync)
  talks/<talkId>.json                    (lo que lee la web: mismo formato que data/*.json)
  renders/<talkId>/<clipId>.mp4          (clips verticales)
  talks/<talkId>.status.json             (RUNNING → DONE / FAILED, para mostrar progreso)
```

- **Región:** us-east-1. **Modelo:** `MODEL_ID` de la Lambda (`us.amazon.ergo-1.0` por defecto, decisión del 14-12-2026; parámetro `ModelId` del stack).
- **Manifiesto:** ver `examples/charla-agentcore.manifest.json`. `talkId` solo `[a-z0-9-]`, el manifiesto va en `jobs/<talkId>/manifest.json` y el audio bajo `raw/`; si no, la state machine termina en `ManifiestoInvalido` sin gastar nada.
- **Fallos:** reintentos con backoff en Transcribe, Lambda y throttling de Bedrock. Si el modelo falla o responde mal, la Lambda usa el reparto proporcional y lo deja anotado en `meta.slidesync`.
- **Falta:** la lectura de slides con un modelo con visión (hoy las slides y bullets vienen en el manifiesto).

## Corrección de la transcripción

La Lambda `TranscriptFixFunction` manda la transcripción a Bedrock por tramos de hasta 600 palabras, con los títulos y bullets de las slides como contexto. El modelo no devuelve el texto: devuelve reemplazos (`{at, count, to}`) y `src/transcript-fix.ts` decide cuáles entran.

- **Se descarta** lo que esté fuera de rango, se pise con otro reemplazo, cambie un número, no se parezca a lo transcrito (salvo siglas y nombres de las slides, como `S3`) o toque palabras que usan `corrections` o `startAfter`. Si un tramo quiere cambiar más del 30 % de sus palabras (y más de 10), se descarta entero.
- **Tiempos:** salen siempre de Transcribe. Si cambia la cantidad de palabras, se reparte el tiempo del tramo.
- **Fallos:** un tramo que falla queda sin corregir. Si falla la Lambda, SlideSync usa `transcribe.json`.
- **Modelo:** parámetro `TranscriptModelId` (llega como `BEDROCK_MODEL_ID`).
- **Para comparar y medir:** `transcriptFix` en `corrected.json` tiene cada cambio, los descartados, los errores, los tokens y `latencyMs`.

## Render de clips

Lo hace el stack de HyperFrames, que se despliega una vez por cuenta y región:

```bash
# Requiere AWS CLI y SAM CLI. Los dos paquetes van en la misma versión.
npx -p hyperframes@0.10.59 -p @hyperframes/aws-lambda@0.10.59 \
  hyperframes lambda deploy --stack-name <stack-de-render> --region us-east-1 --video-arch x86_64 --memory 2048
```

A nuestro pipeline se le pasa solo el nombre de ese stack (parámetro `RenderStackName`): el ARN de la state machine y el bucket salen de sus exports. Mientras el pipeline los use, CloudFormation no deja borrar el stack de render.

| Parámetro | Default | Para qué |
| --- | --- | --- |
| `RenderStackName` | vacío | Vacío = no se renderizan clips |
| `RenderFps`, `RenderWidth`, `RenderHeight` | 30, 1080, 1920 | Formato del MP4 |
| `RenderMaxConcurrency` | 8 | Clips a la vez |
| `RenderMaxParallelChunks` | 1 | Trozos por clip. Clips × trozos tiene que entrar en la concurrencia de Lambda de la cuenta |

Con CDK van por contexto (`infra/README.md`); con `deploy.sh`, `RENDER_STACK_NAME`.

La Lambda de render tiene su propio `package.json` (`functions/render/`): el build baja el ffmpeg de Linux x86_64 y verifica su sha256.

### Stack de la cuenta del equipo

Desplegado por Fernando el 22-12-2026: `eco-clip-render`, en `us-east-1`. Ese es el valor de `renderStackName`.

**Memoria:** la Lambda de HyperFrames quedó en 2.048 MB. La cuenta tiene un tope de 3.008 MB por función y la plantilla de HyperFrames solo acepta múltiplos de 1.024 desde 2.048, así que hoy no se puede subir: el siguiente valor es 3.072. Sin video de fondo el render usó 878 MB; con video, Carli midió 2.036 MB (`docs/medicion-render.md`, PR #7), al borde. Para usar video de fondo con margen hay que pedirle a AWS que suba el tope.

## Desplegar

```bash
npm run deploy:pipeline   # build de la Lambda + cloudformation package/deploy + EventBridge en el bucket
```

Crea roles de IAM (uno por pieza, mínimos): pedir el visto bueno antes (CLAUDE.md).

## Probar

```bash
aws s3 cp pipeline/examples/charla-agentcore.manifest.json \
  s3://eco-clip-media-<cuenta>/jobs/charla-agentcore/manifest.json --region us-east-1
aws stepfunctions list-executions --state-machine-arn <arn> --region us-east-1 --max-results 1
```
