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
    → SlideSync (Lambda: Bedrock Converse propone, el validador decide)
    → Listo            · cualquier error → GuardarError → Fallo
        │
        ▼
  transcripts/<talkId>/transcribe.json   (Transcribe)
  talks/<talkId>.json                    (lo que lee la web: mismo formato que data/*.json)
  talks/<talkId>.status.json             (RUNNING → DONE / FAILED, para mostrar progreso)
```

- **Región:** us-east-1. **Modelo:** `MODEL_ID` de la Lambda (`us.amazon.ergo-1.0` por defecto, decisión del 14-12-2026; parámetro `ModelId` del stack).
- **Manifiesto:** ver `examples/charla-agentcore.manifest.json`. `talkId` solo `[a-z0-9-]`, el manifiesto va en `jobs/<talkId>/manifest.json` y el audio bajo `raw/`; si no, la state machine termina en `ManifiestoInvalido` sin gastar nada.
- **Fallos:** reintentos con backoff en Transcribe, Lambda y throttling de Bedrock. Si el modelo falla o responde mal, la Lambda usa el reparto proporcional y lo deja anotado en `meta.slidesync`.
- **Falta:** render de clips (HyperFrames en Lambda) como paso siguiente después de `SlideSync`, y la lectura de slides con un modelo con visión (hoy las slides y bullets vienen en el manifiesto).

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
