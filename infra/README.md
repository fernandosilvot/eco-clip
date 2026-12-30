# Infraestructura de Eco-clip (AWS CDK en Python)

Dos stacks, desplegables en cualquier cuenta con un perfil de AWS:

| Stack | Qué crea |
| --- | --- |
| `EcoClipStorage` | Con `existingBucket=false`, el bucket `eco-clip-media-<cuenta>` (privado, cifrado, solo HTTPS, eventos a EventBridge, lifecycle en `raw/ transcripts/ jobs/ deploy/`), vocabularios de Transcribe desde `vocab/*.txt` y, opcional, un Budget |
| `EcoClipPipeline` | Todo `pipeline/template.yaml` importado con `CfnInclude` (Step Functions, Lambdas de corrección y slide-sync, roles, regla de EventBridge), más permisos de Bedrock para Nova 2 Lite y Ergo y una política administrada reutilizable (`eco-clip-bedrock-invoke-<región>`) |

`pipeline/template.yaml` y `pipeline/statemachine.asl.json` siguen siendo la fuente de verdad del pipeline: CDK los lee en cada `synth`.
El bucket se retiene al hacer `destroy` (salvo `destroyBucket=true`).

## Requisitos

Node 24+, Python 3.11+, AWS CLI v2 y un perfil de AWS (acá `mi-perfil`) con región `us-east-1`. `make` es opcional.

### Windows (PowerShell)

```powershell
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.13
winget install Amazon.AWSCLI
winget install ezwinports.make     # opcional, solo para usar make
```

Abrir una PowerShell nueva, para que encuentre lo instalado, y seguir:

```powershell
node --version                     # v24 o más
py -3 --version                    # 3.11 o más
aws configure sso --profile mi-perfil
cd infra
```

Si PowerShell bloquea `npm` o `npx` ("la ejecución de scripts está deshabilitada"), usar `npm.cmd` y `npx.cmd` en su lugar.

### macOS y Linux

```bash
brew install node python awscli    # macOS; make ya viene con las herramientas de Xcode
node --version                     # v24 o más
python3 --version                  # 3.11 o más
aws configure sso --profile mi-perfil
cd infra
```

En Linux, Node desde [nodejs.org](https://nodejs.org/en/download), Python y `make` del sistema (en Debian y Ubuntu, también el paquete `python3-venv`) y [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).

## Comandos

Desde `infra`, hay dos formas equivalentes: el CLI de CDK directo o el atajo de `make`. Este es el orden la primera vez:

| Paso | Con `cdk` | Con `make` |
| --- | --- | --- |
| 1. Instalar dependencias (una vez) | `npm ci` | `make install` |
| 2. Validar, sin tocar la cuenta | `npx cdk synth --strict -q` | `make synth` |
| 3. Preparar la cuenta (una vez por cuenta y región) | `npx cdk bootstrap --profile mi-perfil` | `make bootstrap PROFILE=mi-perfil` |
| 4. Ver qué cambiaría | `npx cdk diff --profile mi-perfil` | `make diff PROFILE=mi-perfil` |
| 5. Desplegar los dos stacks | `npx cdk deploy --all --profile mi-perfil` | `make deploy PROFILE=mi-perfil` |

Otros comandos y opciones:

| Para | Con `cdk` | Con `make` |
| --- | --- | --- |
| Listar los stacks | `npx cdk list` | `make list` |
| Ver cambios hechos a mano en la cuenta | `npx cdk drift --profile mi-perfil` | `make drift PROFILE=mi-perfil` |
| Borrar los stacks | `npx cdk destroy --all --profile mi-perfil` | `make destroy PROFILE=mi-perfil` |
| Un solo stack | `npx cdk deploy EcoClipPipeline --profile mi-perfil` | `make deploy STACK=EcoClipPipeline PROFILE=mi-perfil` |
| Cambiar un parámetro | `npx cdk diff -c "clave=valor" --profile mi-perfil` | `make diff CTX="-c clave=valor" PROFILE=mi-perfil` |

- En las dos formas, todos los comandos (`bootstrap` incluido) crean el venv de Python si falta y compilan la Lambda.
- Sin perfil se usa `AWS_PROFILE` o `default`.
- Con `cdk` directo la región sale del perfil: tiene que ser `us-east-1`, la del proyecto. `make` la fija solo (`REGION=` la cambia).
- `make help` lista los comandos. Si hay varios Python, la variable de entorno `PYTHON` elige cuál crea el venv.

## Parámetros (contexto)

Se cambian en `cdk.json` o con `-c "clave=valor"` (repetible, siempre entre comillas dobles: así anda igual en PowerShell y en bash; con `make`, `CTX="-c clave=valor"`).

| Clave | Default | Para qué |
| --- | --- | --- |
| `bucketName` | `eco-clip-media-<cuenta>` | Nombre del bucket |
| `existingBucket` | `true` | El bucket ya existe (cuenta del equipo): no se crea, solo se le activa EventBridge (conserva sus otras notificaciones). En una cuenta nueva: `-c "existingBucket=false"` para crearlo |
| `destroyBucket` | `false` | `true` para que `destroy` vacíe y borre el bucket (solo cuentas de prueba) |
| `lifecycleDays` | `60` | Días hasta borrar lo crudo e intermedio (`raw/ transcripts/ jobs/ deploy/`). `talks/`, `renders/` y `vocab/` no vencen. Las subidas incompletas se abortan al día en todo el bucket |
| `manageVocabularies` | `true` | `false` si los vocabularios ya existen en la cuenta |
| `languageCode` | `es-US` | Idioma de los vocabularios |
| `modelId` | sin valor | `MODEL_ID` de la Lambda de slide-sync. Sin valor queda el `Default` de `pipeline/template.yaml` (Ergo, provisorio hasta el voto con 3 charlas). Ej.: `-c "modelId=us.amazon.nova-2-lite-v1:0"` |
| `transcriptModelId` | sin valor | `BEDROCK_MODEL_ID` de la Lambda que corrige la transcripción (perfil `us.`). Sin valor queda el `Default` de `pipeline/template.yaml` (Nova 2 Lite) |
| `bedrockModels` | Ergo y Nova 2 Lite | Modelos que la Lambda y la política pueden invocar; tiene que incluir el `modelId` que se use. Separados por comas. Ej.: `-c "bedrockModels=us.amazon.ergo-1.0,us.amazon.nova-2-lite-v1:0"` |
| `renderStackName` | sin valor | Stack de HyperFrames ya desplegado en la misma cuenta y región. Sin valor no se renderizan clips. Ej.: `-c "renderStackName=<stack>"` |
| `renderFps`, `renderWidth`, `renderHeight`, `renderMaxConcurrency`, `renderMaxParallelChunks` | sin valor | Pisan los defaults `Render*` de `pipeline/template.yaml` |
| `budgetEmail` / `budgetUsd` | vacío / `10` | Con un email, crea el Budget mensual `eco-clip-cuenta` **sin filtro**: mide todo el gasto de la cuenta (Bedrock on-demand y Transcribe no llevan tags). Avisa al 80 % real y al 100 % previsto |

## Vocabularios

Cada `vocab/<nombre>.txt` crea el vocabulario `<nombre>`: una frase por línea, palabras compuestas con guiones, sin dígitos.
`vocab/eco-clip-agentcore-es.txt` es una base inicial; el de la cuenta del equipo está en `s3://eco-clip-media-<cuenta>/vocab/agentcore-es.txt`.

## Cuenta del equipo (recursos creados a mano)

Ahí ya existen el bucket y el vocabulario, y el pipeline puede estar desplegado con `pipeline/deploy.sh` (stack `eco-clip-pipeline`).
Los nombres fijos de la plantilla (`eco-clip-slidesync`, `eco-clip-pipeline`, grupos de logs) chocan entre los dos: borrar ese stack antes de desplegar `EcoClipPipeline`.

```bash
# con cdk
npx cdk diff --profile equipo -c "manageVocabularies=false" -c "renderStackName=eco-clip-render"
# con make
make diff PROFILE=equipo CTX="-c manageVocabularies=false -c renderStackName=eco-clip-render"
```

Desplegar crea y cambia roles de IAM: pedir el visto bueno del equipo antes (CLAUDE.md). La política `eco-clip-bedrock-invoke-*` no se adjunta sola a ningún rol (por ejemplo, el de Amplify): eso se hace a mano.

## Pendiente

- Desplegar el pipeline con `renderStackName` y correr una charla completa. El stack de HyperFrames ya está en la cuenta del equipo (`pipeline/README.md`, "Render de clips").
