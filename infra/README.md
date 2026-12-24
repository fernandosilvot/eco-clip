# Infraestructura de Eco-clip (AWS CDK en Python)

Dos stacks, desplegables en cualquier cuenta con un perfil de AWS:

| Stack | Qué crea |
| --- | --- |
| `EcoClipStorage` | Con `existingBucket=false`, el bucket `eco-clip-media-<cuenta>` (privado, cifrado, solo HTTPS, eventos a EventBridge, lifecycle en `raw/ transcripts/ jobs/ deploy/`), vocabularios de Transcribe desde `vocab/*.txt` y, opcional, un Budget |
| `EcoClipPipeline` | Todo `pipeline/template.yaml` importado con `CfnInclude` (Step Functions, Lambda de slide-sync, roles, regla de EventBridge), más permisos de Bedrock para Nova 2 Lite y Ergo y una política administrada reutilizable (`eco-clip-bedrock-invoke-<región>`) |

`pipeline/template.yaml` y `pipeline/statemachine.asl.json` siguen siendo la fuente de verdad del pipeline: CDK los lee en cada `synth`.
El bucket se retiene al hacer `destroy` (salvo `destroyBucket=true`).

## Requisitos

Python 3.11+, Node 22+ (el CLI de CDK corre con `npx`) y un perfil de AWS (`aws configure sso` o `aws login`).

## Comandos

```bash
cd infra
make install                         # venv + npm ci (una vez)
make bootstrap PROFILE=mi-perfil     # una vez por cuenta y región
make synth                           # valida y genera cdk.out, sin tocar la cuenta
make diff PROFILE=mi-perfil          # qué cambiaría
make deploy PROFILE=mi-perfil        # despliega los dos stacks
make destroy PROFILE=mi-perfil       # borra los stacks
make drift PROFILE=mi-perfil         # cambios hechos a mano
```

Variables: `PROFILE` (default `default`), `REGION` (default `us-east-1`, la región del proyecto: los perfiles `us.` de Bedrock salen de ahí), `STACK` (default todos; por ejemplo `STACK=EcoClipPipeline`) y `CTX` para pasar contexto.

## Parámetros (contexto)

Se cambian en `cdk.json` o con `CTX="-c clave=valor"`.

| Clave | Default | Para qué |
| --- | --- | --- |
| `bucketName` | `eco-clip-media-<cuenta>` | Nombre del bucket |
| `existingBucket` | `true` | El bucket ya existe (cuenta del equipo): no se crea, solo se le activa EventBridge (conserva sus otras notificaciones). En una cuenta nueva: `CTX="-c existingBucket=false"` para crearlo |
| `destroyBucket` | `false` | `true` para que `destroy` vacíe y borre el bucket (solo cuentas de prueba) |
| `lifecycleDays` | `60` | Días hasta borrar lo crudo e intermedio (`raw/ transcripts/ jobs/ deploy/`). `talks/`, `renders/` y `vocab/` no vencen. Las subidas incompletas se abortan al día en todo el bucket |
| `manageVocabularies` | `true` | `false` si los vocabularios ya existen en la cuenta |
| `languageCode` | `es-US` | Idioma de los vocabularios |
| `modelId` | sin valor | `MODEL_ID` de la Lambda de slide-sync. Sin valor queda el `Default` de `pipeline/template.yaml` (Ergo, provisorio hasta el voto con 3 charlas). Ej.: `CTX='-c modelId=us.amazon.nova-2-lite-v1:0'` |
| `bedrockModels` | Ergo y Nova 2 Lite | Modelos que la Lambda y la política pueden invocar; tiene que incluir el `modelId` que se use. Ej.: `CTX='-c bedrockModels=["us.amazon.ergo-1.0"]'` |
| `renderStackName` | sin valor | Stack de HyperFrames ya desplegado en la misma cuenta y región. Sin valor no se renderizan clips. Ej.: `CTX='-c renderStackName=<stack>'` |
| `renderFps`, `renderWidth`, `renderHeight`, `renderMaxConcurrency`, `renderMaxParallelChunks` | sin valor | Pisan los defaults `Render*` de `pipeline/template.yaml` |
| `slideImageMaxSide` | sin valor | Lado más largo, en píxeles, de las imágenes que salen del PDF. Pisa el default de la plantilla (1920) |
| `budgetEmail` / `budgetUsd` | vacío / `10` | Con un email, crea el Budget mensual `eco-clip-cuenta` **sin filtro**: mide todo el gasto de la cuenta (Bedrock on-demand y Transcribe no llevan tags). Avisa al 80 % real y al 100 % previsto |

## Vocabularios

Cada `vocab/<nombre>.txt` crea el vocabulario `<nombre>`: una frase por línea, palabras compuestas con guiones, sin dígitos.
`vocab/eco-clip-agentcore-es.txt` es una base inicial; el de la cuenta del equipo está en `s3://eco-clip-media-<cuenta>/vocab/agentcore-es.txt`.

## Cuenta del equipo (recursos creados a mano)

Ahí ya existen el bucket y el vocabulario, y el pipeline puede estar desplegado con `pipeline/deploy.sh` (stack `eco-clip-pipeline`).
Los nombres fijos de la plantilla (`eco-clip-slidesync`, `eco-clip-pipeline`, grupos de logs) chocan entre los dos: borrar ese stack antes de desplegar `EcoClipPipeline`.

```bash
make diff PROFILE=equipo CTX="-c manageVocabularies=false -c renderStackName=eco-clip-render"
```

Desplegar crea y cambia roles de IAM: pedir el visto bueno del equipo antes (CLAUDE.md). La política `eco-clip-bedrock-invoke-*` no se adjunta sola a ningún rol (por ejemplo, el de Amplify): eso se hace a mano.

## Pendiente

- Desplegar el pipeline con `renderStackName` y correr una charla completa. El stack de HyperFrames ya está en la cuenta del equipo (`pipeline/README.md`, "Render de clips").
