# Eco-clip

**Para una speaker que dio una charla de 30 minutos en un meetup y tiene el PDF, el audio del celular y cero tiempo.**

Eco-clip convierte las slides y el audio (o un video largo) en clips verticales con subtítulos, un carrusel y un mini-sitio para compartir, todo con la marca de sus propias slides y sin editar en línea de tiempo.

Proyecto para el AWS Amplify Competition · categoría **#personal-expression** · licencia MIT.

Equipo inscrito: Fernando (Chile) y Carli (Bolivia). Matías colabora sin participar del concurso. Detalle en [`docs/equipo.md`](docs/equipo.md).

## Qué lo hace distinto

- **Slide-sync:** cada bullet aparece en el frame exacto en que se pronuncia. El modelo propone el mapa slide-palabra y el código lo valida; si falla, se reparte por tiempo.
- **Marca desde las slides:** colores y fuentes del PDF se normalizan a un `brand.json` que alimenta clips, carrusel y mini-sitio.
- **Modo sin video:** con solo slides y audio, los clips muestran la transcripción animada sobre la slide.

## Demo

En vivo (rama `dev`): https://pr-12-mb3t--eco-clip.amplify.app (Amplify Gen 3, us-east-1). Estado del proyecto, enlaces y checklist del concurso: [`docs/tablero.md`](docs/tablero.md).


- Página principal: vista previa en el navegador de la charla semilla, sin login.
- `/t/charla-demo`: mini-sitio público.
- `/costs`: costo por charla. `/health` y `/api/health`: estado.

## Arquitectura

| Pieza | Dónde corre | Por qué |
| --- | --- | --- |
| Web app Next.js (pantallas, editor, mini-sitio) | Amplify Hosting, plan Basic | Lo exigen las reglas |
| Login y base de proyectos | Amplify Gen 3 (Postgres + Better Auth) | Viene incluido |
| Subida de archivos | Amplify + S3, integración sin claves | Viene incluido |
| Guion, momentos, slide-sync | Amplify + Bedrock, Converse API, modelo por tarea | Viene incluido |
| Transcripción por palabra | Amazon Transcribe, fuera de Amplify | El modo `scoped` solo permite S3, Bedrock y DSQL |
| Render de video | HyperFrames en Lambda + Step Functions | Amplify corta todo a los 60 s |

Flujo: la app escribe `jobs/<id>/manifest.json` en S3; una notificación de S3 dispara una Lambda que inicia la state machine (Transcribe, Bedrock, render en paralelo) y escribe `status.json`; el frontend consulta el estado.

## Modelos (us-east-1, verificados el 14-12-2026)

| Tarea | Variable | Por defecto | Precio entrada / salida por millón de tokens |
| --- | --- | --- | --- |
| Guion | `BEDROCK_MODEL_ID_SCRIPT` | `us.anthropic.claude-sonnet-5-5` | 2,00 / 10,00 USD |
| Slide-sync | `BEDROCK_MODEL_ID_SLIDESYNC` | `us.anthropic.claude-sonnet-5-5` | 2,00 / 10,00 USD |
| Tareas baratas | `BEDROCK_MODEL_ID_CHEAP` | `us.anthropic.claude-haiku-5-5` | 0,10 / 0,50 USD |
| Alternativa sin Marketplace | cualquiera | `us.amazon.ergo-1.0` | 1,10 / 3,30 USD |
| Alternativa multimodal, sin Marketplace | cualquiera | `us.amazon.nova-2-lite-v1:0` | 0,33 / 2,75 USD |
| Alternativa | cualquiera | `us.openai.gpt-5.5` | por confirmar |

Los valores por defecto son provisorios: en S1 se comparan Nova 2 Lite, Ergo y Claude Haiku 5.5 con 3 charlas reales (ver `docs/plan.md`). Ergo solo acepta texto.

Los precios de Claude son la tarifa de Anthropic; el de Ergo sale de la AWS Pricing API. Confirmar los de Bedrock en la consola antes de publicar.

## Costo por charla

Una charla de 45 minutos (8 clips, reel, carrusel y mini-sitio) cuesta unos **0,72 USD** con Sonnet 5.5 + Haiku 5.5, **0,61 USD** solo con Ergo o **0,53 USD** solo con Nova 2 Lite: Transcribe 0,27, render 0,16 (8 clips medidos en Lambda + reel estimado), S3 0,02 y el resto Bedrock. 50 charlas al mes suman unos 36 USD. Detalle en `/costs`. El AWS Budget de 10 USD con alerta lo crea el CDK de `infra/` (pendiente de desplegar).

## Reproducir

Requisitos: AWS CLI 2.43+, Node.js 24+, uv, FFmpeg, Docker o Finch, SAM CLI.

```bash
# 1. Sesión AWS y Agent Toolkit con la skill de Amplify
aws login
aws configure agent-toolkit --region us-east-1
aws agent-toolkit add-skill --skill-name aws-amplify
aws agent-toolkit list-installed-skills

# 2. Local
cp .env.example .env.local
npm install
npm test
npm run dev

# 3. Amplify Gen 3
aws amplifygen3 create --name eco-clip --region us-east-1
aws amplifygen3 integration connect s3 --name media --id <bucket> --env preview --env production
aws amplifygen3 integration connect bedrock --name writer --app eco-clip \
  --arn arn:aws:bedrock:us-east-1:<account>:inference-profile/us.anthropic.claude-sonnet-5-5 \
  --env preview --env production
aws amplifygen3 deploy -e preview
```

## Qué no hace

No reencuadra rostros, no publica directo en redes, no edita en línea de tiempo, no acepta PPTX (se pide PDF) y no dobla audio.

## Documentos

- `docs/plan.md`: plan hasta el 15 de enero.
- `docs/decisiones.md`: decisiones del equipo.
- `docs/agent-toolkit-proof.md`: prueba de uso de la skill de Amplify.
- `docs/plan-b.md`: qué hacer si algo falla.
