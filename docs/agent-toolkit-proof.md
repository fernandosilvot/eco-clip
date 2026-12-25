# Prueba de uso del Agent Toolkit y la skill de Amplify

Las reglas piden: "Install the AWS Agent Toolkit with the AWS Amplify skill and use it to build the application."

**Estado (17-12-2026): las integraciones S3 y Bedrock y el deploy a `preview` se hicieron con la skill cargada, en la cuenta del equipo (A, 730335553338).**
El `create` de la app (14-12) se hizo sin la skill: hasta el 17-12 `aws agent-toolkit list-installed-skills` devolvía `[]` en la máquina de Fernando. Esa parte no se da por cumplida; lo demás sí (sección "Uso en la cuenta del equipo").

## Instalación

Fecha: 15 de diciembre de 2026. Máquina de Carli, AWS CLI 2.44.0 (Homebrew; la 2.36 que venía no trae `amplifygen3`), agente Claude Code.

```bash
aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code --region us-east-1
aws agent-toolkit list-installed-skills
```

Salida completa en [`docs/evidencia/list-installed-skills.txt`](evidencia/list-installed-skills.txt): `aws-amplify` v3 en `~/.claude/skills/aws-amplify/SKILL.md`.
Captura de pantalla para el video: PENDIENTE (`docs/img/list-installed-skills.png`).

## Cómo se usó la skill (15-12-2026)

El agente cargó la skill con `Skill(aws-amplify)` antes de tocar nada y siguió sus reglas:

| Regla de `SKILL.md` | Qué hizo el agente |
| --- | --- |
| "Gen 3 or Gen 2: Decide First": el primer archivo que aparece decide (`amplify.jsonc` = Gen 3) | Leyó `amplify.jsonc` en la raíz y no encontró `amplify/backend.ts` ni `amplify_outputs.json`: **Gen 3**, solo `aws amplifygen3`, nunca `npx ampx` |
| Crítica 1: "Verify credentials first: `aws amplifygen3 app list`" | `aws sts get-caller-identity` y `aws amplifygen3 app list`: cuenta de Carli, `No apps found in this account and region.` |
| `getting-started.md`, Opción C ("Clone a teammate's app"): comprobar con `app get` antes del primer deploy y avisar si el nombre ya es una app que este proyecto no creó | **No ejecutó `create`**: la app `eco-clip` vive en la cuenta de Fernando y la cuenta del equipo sigue sin decidirse (`docs/decisiones.md`). `create` crea roles IAM |
| Crítica 3: "Wait for the user's own yes before `deploy -e production`", y antes de crear recursos IAM o facturables | Detenido: espera la decisión de cuenta y el sí del equipo |

## Tareas hechas con la skill

| Fecha | Tarea | Comando que ejecutó el agente | Commit |
| --- | --- | --- | --- |
| 15-12-2026 | Instalar la skill | `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` | este PR |
| 15-12-2026 | Verificar credenciales | `aws amplifygen3 app list` | este PR |
| 14-12-2026 | `create` de la app (**sin la skill**) | `aws amplifygen3 create --name eco-clip --region us-east-1` | — |
| 17-12-2026 | Instalar la skill en la máquina de Fernando | `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code --region us-east-1` | — |
| 17-12-2026 | Verificar credenciales (regla crítica 1) | `aws amplifygen3 app list` → `eco-clip` | — |
| 17-12-2026 | Integración S3 | `aws amplifygen3 integration connect s3 --name media --id eco-clip-media-730335553338 -e preview` | — |
| 17-12-2026 | Integración Bedrock (sin `--arn`: todos los modelos, mientras se decide el default) | `aws amplifygen3 integration connect bedrock --name writer -e preview` | — |
| 17-12-2026 | Variables de modelo | `aws amplifygen3 var set BEDROCK_MODEL_ID_{SCRIPT,SLIDESYNC,CHEAP} us.amazon.nova-2-lite-v1:0 -e preview` | — |
| 17-12-2026 | Deploy a preview | `aws amplifygen3 deploy -e preview --app eco-clip` → deploy `myglfj1frm`, 23 s | `906129b` |
| 25-12-2026 | Conectar el repo de GitHub (producción sigue a `main`, preview despliega cada PR) | `aws amplifygen3 app edit --git https://github.com/fernandosilvot/eco-clip --git-branch main` y `aws amplifygen3 env edit --env preview --deploy-on-pull-request enable --deploy-on-push disable --auto-promote disable` | — |
| 25-12-2026 | Integraciones S3 y Bedrock, variables y secreto en producción | `aws amplifygen3 integration connect s3 ... -e production`, `integration connect bedrock --name writer -e production`, `var set ... -e production` | — |
| 25-12-2026 | **Primer deploy de producción** (merge de `dev` a `main`) | Deploy `ywjisg58wg`, https://eco-clip.amplify.app. Evidencia: [`docs/evidencia/deploy-produccion-20261225.txt`](evidencia/deploy-produccion-20261225.txt) | `a26eaea` |

## Uso en la cuenta del equipo (17-12-2026)

Máquina de Fernando, AWS CLI 2.43.7, agente Claude Code. Salida de `list-installed-skills` en [`docs/evidencia/list-installed-skills-fernando.txt`](evidencia/list-installed-skills-fernando.txt).
El agente cargó la skill con `Skill(aws-amplify)` antes de ejecutar nada y leyó `references/integration-aws.md`, `references/core-var.md` y `references/deployment-deploy.md`.

| Regla de `SKILL.md` o de sus referencias | Qué hizo el agente |
| --- | --- |
| "Gen 3 or Gen 2: Decide First" | `amplify.jsonc` en la raíz, sin `amplify/backend.ts`: Gen 3, solo `aws amplifygen3` |
| Crítica 1: "Verify credentials first" | `aws amplifygen3 app list` antes de cualquier cambio |
| `integration-aws.md`: revisar que el bucket cifre y rechace HTTP antes de conectarlo | `get-bucket-encryption` → AES256; `get-bucket-policy` → sin política. Lo avisó al usuario: falta denegar `aws:SecureTransport=false` |
| Crítica 2: "Recommend `npm run build` locally before deploying" | `npm run build` local OK antes del deploy |
| `deployment-deploy.md`, checklist 3: no subir nada secreto | `git status` limpio y sin `.env*` reales antes de desplegar |
| Crítica 3: esperar el sí del usuario antes de cambios de IAM | Las integraciones amplían el rol de `preview`: pidió y esperó la aprobación explícita del usuario. `production` no se tocó |
| `integration-aws.md`, Bedrock: avisar que una URL de `preview` es pública y que cualquiera puede generar llamadas facturadas | Lo avisó y propuso proteger `/api/health?deep=1` (hecho: exige el header `x-health-key`) |

Verificación después del deploy: `/api/health?deep=1` respondió `ok` con las dos llamadas a Nova 2 Lite (antes `degraded` por `AccessDenied`), y la política de sesión del deploy incluye `bedrock:InvokeModel` y `s3:Get/Put/Delete/List` solo sobre el bucket.

## Extractos

PENDIENTE: pegar 2 o 3 momentos donde el agente cita `SKILL.md` antes de actuar al crear, integrar y desplegar, y el momento en que se detiene antes de `deploy -e production` (segmento 1:45 a 2:10 del video).
