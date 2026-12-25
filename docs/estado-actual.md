# Estado actual de Eco-clip

Diagnóstico del 14 de diciembre de 2026 (noche, hora de Chile). Cuenta AWS 730335553338, región us-east-1.
Todas las consultas a AWS fueron de solo lectura. Nada se creó ni se modificó en la nube.

## Actualización del 22-12-2026: stack de render y límites de Lambda

Aprobado por Fernando. Desplegado desde su máquina con `hyperframes@0.10.59` y `@hyperframes/aws-lambda@0.10.59` (SAM CLI 1.175.0).

| Componente | Estado | Evidencia |
| --- | --- | --- |
| Stack de HyperFrames `eco-clip-render` | DESPLEGADO Y VERIFICADO | `describe-stacks` → `CREATE_COMPLETE`. Comando: `hyperframes lambda deploy --stack-name eco-clip-render --region us-east-1 --video-arch x86_64 --memory 2048` |
| Lambda `hyperframes-render` | DESPLEGADO Y VERIFICADO | 2.048 MB, x86_64, timeout de 900 s, sin concurrencia reservada |
| State machine `hyperframes-render` | DESPLEGADO Y VERIFICADO | Render de prueba `SUCCEEDED` (abajo) |
| Bucket `eco-clip-render-renderbucket-b0p6dvixp4az` | DESPLEGADO | Lo crea el stack con `Retain`: no se borra con `lambda destroy`. Guarda el MP4 de prueba |
| Exports para el pipeline (PR #9) | DESPLEGADO Y VERIFICADO | `eco-clip-render-RenderStateMachineArn` y `eco-clip-render-RenderBucket`, los nombres que importa `pipeline/template.yaml` con `RenderStackName=eco-clip-render` |
| Otros recursos del stack | DESPLEGADO | Roles `RenderFunctionRole` y `RenderStateMachineRole`, 3 alarmas de CloudWatch, grupo de logs de la state machine |
| Concurrencia de Lambda de la cuenta | 1.000 (antes 10) | Cuota `L-B99A9384`. Pedida el 21-12 y aprobada por AWS el 22-12 (caso 179789882400927). `get-account-settings` → 1000 |
| Memoria máxima por función | **3.008 MB** | El primer deploy con 10.240 MB (el valor por defecto) falló con `MemorySize ... less than or equal to 3008` y CloudFormation lo revirtió. Se borraron el stack fallido y su bucket vacío. El template solo acepta 2.048, 3.072…, así que el único valor posible es 2.048 |

**Render de prueba (22-12):** el clip `c1` de `data/charla-agentcore.json` (39,4 s, sin video de fondo), generado con `render/build-clip-project.mjs` del PR #7.

| Medida | Valor |
| --- | --- |
| Tiempo de la ejecución | 43 s |
| Costo informado por el CLI | 0,0045 USD (en la cuenta de Carli: 0,0043) |
| Salida | H.264, 1080×1920, 30 fps, 1.183 fotogramas, 39,4 s, 1,7 MB. Revisado un fotograma: marca, bullets y subtítulos correctos |
| Trozos | 4 en paralelo, de 25 a 31 s facturados cada uno |
| Memoria máxima usada | 878 de 2.048 MB |

Pendiente:
- Un clip **con** video de fondo. En la cuenta de Carli llegó a 2.036 de 2.048 MB, y para más memoria hay que pedir a AWS que suba el tope de 3.008 MB.
- La llamada desde nuestra state machine (PR #9, depende del #4).
- `aws-sam-cli-managed-default` ya estaba en `DELETE_FAILED` desde junio de 2026, porque su bucket no está vacío. Es de otro proyecto y no se tocó; SAM igual pudo usar su bucket.

## Actualización del 17-12-2026

Hecho con la skill `aws-amplify` cargada, con aprobación del usuario para los cambios de IAM en `preview`:

| Componente | Antes (14-12) | Ahora (17-12) | Evidencia |
| --- | --- | --- | --- |
| Integración S3 `media` | No existía | DESPLEGADO Y VERIFICADO en `preview` | `integration list`; la política de sesión del deploy `myglfj1frm` da `s3:Get/Put/Delete/List` solo sobre el bucket. Que la web lea y escriba en S3: PENDIENTE (ninguna ruta lo usa todavía) |
| Integración Bedrock `writer` (sin `--arn`) | No existía | DESPLEGADO Y VERIFICADO en `preview` | `/api/health?deep=1` → `ok` con Nova 2 Lite (antes `degraded`) |
| Variables `BEDROCK_MODEL_ID_*` | Vacías | `us.amazon.nova-2-lite-v1:0` en `preview` | `var list -e preview --all` |
| Deploy activo de `preview` | `5vuqohww51` | `myglfj1frm` (commit `906129b`) | `aws amplifygen3 deploy` |
| Skill `aws-amplify` en la máquina de Fernando | `[]` | Instalada (v3) | `docs/evidencia/list-installed-skills-fernando.txt` |
| Roles IAM con `PowerUserAccess` | PENDIENTE DE VERIFICACIÓN | Es el default del CLI: en modo `scoped` la app solo usa lo de sus integraciones; el build corre con el rol completo | `SKILL.md`, sección "Security Considerations" |
| `npm run build:pipeline` | PENDIENTE | OK (probado el 17-12 con los PRs #2 a #4 fusionados en una copia aparte) | — |
| Cuenta del proyecto | Sin decidir | A (730335553338) | `docs/decisiones.md` |
| Lifecycle del bucket | `borrar-a-30-dias` sobre todo el bucket | `vencer-raw`, `vencer-transcripts`, `vencer-jobs`, `vencer-deploy` a 60 días + `abortar-multipart` (1 día). `talks/`, `renders/` y `vocab/` no vencen. Mismos nombres y días que `infra/` (PR #4) | `get-bucket-lifecycle-configuration`; `head-object`: `vocab/agentcore-es.txt` sin vencimiento, el audio de muestra vence el 13-02-2027 |

Sigue pendiente: pipeline sin desplegar, bucket sin política que rechace HTTP, Budget, render con HyperFrames.

## Estados usados

| Estado | Qué significa | Evidencia mínima |
| --- | --- | --- |
| **DESPLEGADO Y VERIFICADO** | El recurso existe y una prueba funcional dio el resultado esperado | Consulta al recurso + prueba funcional |
| **IMPLEMENTADO SIN DESPLIEGUE** | Hay código o plantilla en el repo, pero el recurso no existe en la cuenta | Archivo en el repo + consulta que no lo encuentra |
| **PROPUESTO SIN IMPLEMENTACIÓN** | Aparece en el README o en el plan, pero no hay código ni recurso | Búsqueda en el repo y en la cuenta |
| **PENDIENTE DE VERIFICACIÓN** | Existe, pero falta la prueba que demuestre que funciona como se espera | Consulta al recurso, sin prueba funcional |

## Respuesta corta: ¿qué arquitectura está desplegada además de Amplify?

**Ninguna pieza de cómputo.** Fuera de Amplify Hosting solo existen recursos de apoyo creados a mano para las pruebas del día 1:
el bucket `eco-clip-media-730335553338`, el vocabulario de Transcribe `eco-clip-agentcore-es` y 3 trabajos de Transcribe ya terminados.
El pipeline (Step Functions, Lambda de slide-sync y regla de EventBridge) está escrito en `pipeline/`, pero **nunca se desplegó**.
El render de video con HyperFrames en Lambda está desplegado desde el 22-12 (stack `eco-clip-render`, ver la actualización de ese día), pero el pipeline todavía no lo llama. Los 3 clips de la demo salieron de un prototipo local con FFmpeg.

## Inventario por componente

### Amplify Gen 3

| Componente | Estado | Evidencia |
| --- | --- | --- |
| App `eco-clip` | DESPLEGADO Y VERIFICADO | `aws amplifygen3 app get`: creada el 14-12 14:56, ARN `arn:aws:amplifygen3:us-east-1:730335553338:app/eco-clip` |
| Entorno `preview` (frontend Next.js 16.5.1) | DESPLEGADO Y VERIFICADO | `deployment list`: 6 deploys SUCCEEDED, activo `5vuqohww51` (14-12 17:18, equivale al commit `8e5fbec`). `curl /` → 200. `logs get`: el servidor arranca sin errores |
| `/api/health` (rápido) | DESPLEGADO Y VERIFICADO | Responde `status: ok`, `region: us-east-1` |
| `/api/health?deep=1` (llamada a Bedrock) | DESPLEGADO, **FALLA** | Responde `degraded`: el rol `Amplify-eco-clip-preview-role-dfd87961` no tiene `bedrock:InvokeModel` sobre los perfiles de Claude |
| Entorno `production` | Creado, **sin deploy** | `env get -e production`: sin deploy activo ni URL |
| Integración S3 | PROPUESTO SIN IMPLEMENTACIÓN | `integration list`: ninguna. El README la describe |
| Integración Bedrock | PROPUESTO SIN IMPLEMENTACIÓN | `integration list`: ninguna |
| Variables de entorno | Sin configurar | `var list -e preview --all` y `-e production`: vacías. La web usa los modelos por defecto (Claude) |
| Backend (Postgres + auth) | PROPUESTO SIN IMPLEMENTACIÓN | `branch list` y `backend info`: sin backend. `migration list`: 0. No hay carpeta `migrations/` |
| Control de acceso | Desactivado a propósito | `access-control get -e preview`: no está activo (la demo es pública) |
| Logs de acceso, WAF y base de datos | Sin configurar | `logs-config get -e preview` |
| Deploy desde Git | Sin configurar | `env get`: sin ramas, deploy manual con `aws amplifygen3 deploy` |
| Roles IAM de los entornos | PENDIENTE DE VERIFICACIÓN | `Amplify-eco-clip-preview-role-*` y `-production-role-*` tienen `PowerUserAccess`, pero el modo **Scoped** limita los permisos efectivos (el error de Bedrock lo confirma). Falta revisar con el equipo si esa política es la que crea `create` por defecto |

### Fuera de Amplify

| Componente | Estado | Evidencia |
| --- | --- | --- |
| Bucket `eco-clip-media-730335553338` | DESPLEGADO Y VERIFICADO | Existe desde el 14-12. Bloqueo de acceso público completo, cifrado AES256, sin CORS. Contiene el audio de muestra, 3 transcripciones y `vocab/agentcore-es.txt`. No hay nada en `jobs/` ni `talks/` |
| Regla de lifecycle del bucket | DESPLEGADO, **RIESGO** (resuelto el 17-12, ver la actualización) | `borrar-a-30-dias` sobre todo el bucket. Lo que se suba después del 13-01 se borra antes del 12-02, cuando termina la evaluación. Ver pendientes |
| Notificaciones del bucket a EventBridge | PROPUESTO SIN IMPLEMENTACIÓN | `get-bucket-notification-configuration`: vacío. Las agrega `pipeline/deploy.sh` |
| Vocabulario `eco-clip-agentcore-es` | DESPLEGADO Y VERIFICADO | `get-vocabulary`: es-US, READY. Se usó en las transcripciones `-vocab` y `-vocab2` |
| Trabajos de Transcribe | DESPLEGADO Y VERIFICADO (uso manual) | 3 trabajos `eco-clip-muestra-agentcore-*` COMPLETED el 14-12. Resultado en `docs/plan.md`, prueba 6 |
| State machine `eco-clip-pipeline` | IMPLEMENTADO SIN DESPLIEGUE | `pipeline/statemachine.asl.json` + `template.yaml`. `list-state-machines`: no existe |
| Lambda `eco-clip-slidesync` | IMPLEMENTADO SIN DESPLIEGUE | `pipeline/functions/slidesync/index.ts`. `list-functions`: no existe |
| Regla EventBridge `eco-clip-manifest-uploaded` | IMPLEMENTADO SIN DESPLIEGUE | En `template.yaml`. `list-rules`: no existe |
| Stack CloudFormation `eco-clip-pipeline` | IMPLEMENTADO SIN DESPLIEGUE | `list-stacks`: no existe |
| Render HyperFrames en Lambda | PROPUESTO SIN IMPLEMENTACIÓN | No hay código ni recursos. Los clips de `public/media/clips/` salieron de `scripts/render_vertical.py` (FFmpeg) |
| Lectura de slides con visión / `brand.json` automático | PROPUESTO SIN IMPLEMENTACIÓN | Hoy slides, bullets y marca vienen escritos a mano en el manifiesto. `scripts/extract_brand.py` no sirve para PDFs que son imágenes (`docs/plan.md`) |
| Carrusel PDF | PROPUESTO SIN IMPLEMENTACIÓN | Solo hay textos en `carousel[]` del JSON |
| AWS Budget de 10 USD | PROPUESTO SIN IMPLEMENTACIÓN | `describe-budgets`: no hay ninguno de Eco-clip (la cuenta tiene otros, como `Monthly-Cost-Limit-50USD`) |
| Agent Toolkit con la skill `aws-amplify` | PROPUESTO SIN IMPLEMENTACIÓN | `aws agent-toolkit list-installed-skills` → `[]`. Lo exigen las reglas del hackathon. `docs/agent-toolkit-proof.md` está sin completar |

### Modelos de Bedrock (prueba del día 1, `docs/plan.md`)

| Modelo | Estado |
| --- | --- |
| `us.amazon.nova-2-lite-v1:0` | DESPLEGADO Y VERIFICADO: responde desde la CLI (387 ms) y generó el slide-sync de la demo (`meta.slidesync` en `data/charla-agentcore.json`) |
| `us.amazon.ergo-1.0` | DESPLEGADO Y VERIFICADO desde la CLI (855 ms, solo texto, necesita `maxTokens` ≥ 400) |
| Claude Sonnet 5.5 / Haiku 5.5, GPT-5.5 | Sin acceso: `AccessDeniedException` "not available for this account". Son de Marketplace: según la ayuda de `integration connect bedrock`, hay que llamarlos una vez desde la consola |

## Repositorio

| Ítem | Estado | Evidencia |
| --- | --- | --- |
| Rama | `main`, 8 commits, último `af54f02` | `git log` |
| Cambios sin commit | `package.json`: el script `test` pasó a `node --test "tests/*.test.ts"` | Antes fallaba con `MODULE_NOT_FOUND` |
| `npm ci` | OK | Aviso: el `postinstall` de esbuild queda bloqueado hasta aprobarlo (`npm install-scripts approve esbuild`). Puede afectar `npm run build:pipeline` (PENDIENTE DE VERIFICACIÓN) |
| `npm test` | OK: 9 de 9 | `tests/slidesync.test.ts`, `tests/talk-builder.test.ts` |
| `npm run build` | OK | Rutas: `/`, `/costs`, `/health`, `/api/health`, `/t/charla-agentcore`, `/t/charla-demo` |
| `npx tsc --noEmit` | OK | Sin errores en el alcance de `tsconfig.json` |
| Dependencia `@aws-sdk/client-s3` | Falta en `package.json` | La importa la Lambda. En Lambda viene con el runtime |

## Cómo correr el proyecto

```bash
npm ci                 # Node 24+
npm test               # 9 tests: validador slide-sync y armado de la charla
npm run dev            # http://localhost:3000, modo demo con data/*.json
npm run build          # build de producción
npm run day1           # prueba de modelos (llama a Bedrock: costo por uso)
```

La demo no necesita credenciales de AWS: lee `data/charla-agentcore.json` y el video de `public/media/`.

## Pendientes detectados (sin responsable asignado todavía)

1. Instalar las skills del Agent Toolkit y completar `docs/agent-toolkit-proof.md` (requisito del hackathon).
2. Conectar las integraciones de S3 y Bedrock en `preview` y cargar `BEDROCK_MODEL_ID_*` (cambio de IAM: requiere aprobación).
3. Desplegar el pipeline (`npm run deploy:pipeline`, crea roles de IAM: requiere aprobación).
4. ~~Ajustar el lifecycle del bucket~~: hecho el 17-12 (reglas por prefijo a 60 días; `talks/`, `renders/` y `vocab/` no vencen).
5. Crear el Budget de 10 USD.
6. Proteger o quitar `/api/health?deep=1`: hoy cualquiera puede generar llamadas a Bedrock.
7. Timeout de la state machine: si pasa las 2 h, `status.json` queda en RUNNING para siempre.
8. Agregar `@aws-sdk/client-s3` a `package.json` y hacer commit del arreglo de `npm test`.
9. Corregir el README: describe integraciones, backend y Budget que no existen.
