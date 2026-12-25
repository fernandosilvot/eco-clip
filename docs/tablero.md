# Tablero de Eco-clip

Punto de entrada único del equipo: dónde ver cada cosa, cómo estamos y qué falta para cumplir las reglas del concurso.
Actualizado el **25-12-2026**. Quien cambie algo de lo que aparece acá, actualiza este archivo en el mismo commit.


## Versión del 25-12-2026 en producción

Deploy `7f74i4w3vl` en https://eco-clip.amplify.app (PR #18, `dev` → `main`). Puerta: premortem aprobado (`docs/premortem/premortem-transcript-20261225-produccion.md`).

| Qué | Dónde | Prueba |
| --- | --- | --- |
| Probar sin clave con tus slides o tu PDF | `/probar` | E2E en producción 19/19 |
| Home con historia, antes → después y arquitectura | `/` | Contiene los links y Open Graph; un bot de IA la lee (200) |
| Carga del equipo con clave | `/nueva` → `/estado/<id>` | E2E 18/18: S3 firmado, CORS, manifiesto, idempotencia |
| Mini-sitio de charlas nuevas desde S3 | `/t/<id>` | Una charla subida a `talks/` se muestra; inexistente → 404 |
| Vigilancia | GitHub Actions cada 6 h hasta el 1-03 | Incluye `/probar` |

**Falta para ganar (premortem):** pipeline de punta a punta con una charla real en `DONE` antes del 3-01, video y artículo, que la innovación la desplieguen y cuenten los inscritos, una prueba a ciegas con IA sobre la URL, y el Budget.

## 1. Dónde ver cada cosa

| Qué | Dónde |
| --- | --- |
| Rama `dev` funcionando (todo lo integrado) | La URL del PR fijo `dev` → `main` (se reabre con cada versión) |
| Cada PR | La URL del check verde "Amplify Gen 3: eco-clip (preview)" en el PR |
| **Producción (`main`)** | **https://eco-clip.amplify.app** (desde el 25-12). Vigilada cada 6 h por GitHub Actions hasta el 1-03 |
| Demo estática anterior | https://preview-p5ay--eco-clip.amplify.app (deploy manual del 17-12; ya no cambia sola) |
| Estado del servicio | `/health` y `/api/health` en cualquiera de las URLs |
| Costos estimados por charla | `/costs` en cualquiera de las URLs |
| Consola de Amplify | https://us-east-1.console.aws.amazon.com/amplifygen3/apps/eco-clip |
| Repo y PRs | https://github.com/fernandosilvot/eco-clip/pulls |
| Reglas del concurso | https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas |

Documentos del repo:

| Documento | Para qué |
| --- | --- |
| `docs/flujo-ramas.md` | Cómo se trabaja con `main`, `dev` y los PRs |
| `docs/estado-actual.md` | Inventario de AWS con evidencia de cada componente |
| `docs/plan.md` | Semanas, entregables y criterios de aceptación |
| `docs/contracts.md` | Formatos compartidos: bucket, manifiesto, estado, charla, render |
| `docs/reparto-equipo.md` | Quién hace qué (propuesta) |
| `docs/arquitectura.md` | Diagramas: estado actual y objetivo |
| `docs/decisiones.md` | Decisiones tomadas y pendientes |
| `docs/agent-toolkit-proof.md` | Prueba del uso de la skill de Amplify (requisito) |
| `docs/medicion-render.md` | Tiempos y costos medidos del render |

## 2. Cómo estábamos y cómo estamos

| Tema | 14-12 | 25-12 |
| --- | --- | --- |
| Web | Demo estática en `preview`, deploy a mano | Repo conectado a Amplify: cada PR con su URL, `dev` con URL propia, `main` = producción |
| Integraciones de Amplify | Ninguna | S3 (`media`) y Bedrock (`writer`) en `preview` y `production` |
| Bedrock desde la web | `degraded` (sin permiso) | `ok` con Nova 2 Lite; `?deep=1` protegido con clave |
| Skill `aws-amplify` | No instalada | Instalada y usada para integraciones y deploys (el `create` del 14-12 fue sin ella) |
| Bucket | Borraba todo a los 30 días | Reglas por prefijo; `talks/`, `renders/` y `vocab/` no vencen |
| Render (HyperFrames en Lambda) | No existía | Stack `eco-clip-render` desplegado; clip de prueba en 43 s por 0,0045 USD |
| Límites de Lambda | 10 ejecuciones simultáneas | 1.000 (aprobado por AWS). Memoria máxima por función: 3.008 MB |
| Pipeline (Step Functions) | Escrito, sin desplegar | Igual: falta fusionar #4 y #9 y desplegar con CDK |
| Pantalla de carga | No existe | Igual. La pidió el equipo (Fernando) |
| Budget de 10 USD | No existe | Igual: lo crea el CDK del #4 |

## 3. PRs abiertos y orden

| PR | De | Qué | Estado |
| --- | --- | --- | --- |
| #4 | Matías | CDK en `infra/` | Base de la cadena del pipeline |
| #9 | Matías | Render en la state machine | Sobre #4 |
| #13 | Carli | Rediseño del clip (borrador) | Sobre #9. Falta validar el manifiesto y `MaxSpeakerLabels` |
| #14 | Matías | Imágenes de las diapositivas desde el PDF (borrador) | Sobre #13 |
| #10 | Fernando | La web reproduce clips desde `fileKey` | Listo para revisar |
| #2 | Carli | Modelos Ergo y Nova 2 Lite | Conflicto en `docs/decisiones.md` |
| `dev` → `main` | — | PR fijo de versión | Fusionarlo es pasar a producción. El #12 se fusionó el 25-12 (primer deploy) |

Orden: **#4 → #9 → #13 → #14**, en paralelo #10 y #2. Todo hacia `dev`.

## 4. Lo que exigen las reglas y cómo estamos

Fuente: bases oficiales (pestaña Reglas, actualizadas el 9-12-2026), leídas el 25-12. Premortem con riesgos y plan revisado en `docs/premortem/`.

### Requisitos de la entrega

| Requisito | Estado | Falta |
| --- | --- | --- |
| Prueba de que la skill de Amplify se instaló en el Agent Toolkit **y se usó para construir la app** | 🟡 Parcial | El `create` se hizo sin la skill. Seguir haciendo con ella todos los deploys e integraciones y anotarlos en `docs/agent-toolkit-proof.md`, con capturas |
| App en AWS Amplify, **en la capa gratuita** | ✅ | Plan Basic. No subir de plan (por eso hay solo 2 entornos) |
| App viva en una URL pública **durante todo el juicio** | 🟢 | https://eco-clip.amplify.app desde el 25-12. Vigilancia cada 6 h (`.github/workflows/vigilancia-produccion.yml`) que abre un issue si se cae, hasta el 1-03 |
| Repo con el código y un README que permita correrlo | 🟡 | El README dice que hay un Budget de 10 USD (no existe) y que la app vive hasta el 12-02. Corregir al final |
| Video de menos de 3 minutos mostrando la app | 🔴 | S4 (7 al 11-01) |
| Artículo de 500+ palabras: qué es, por qué importa, momento "ajá", un consejo, qué aprendimos y **cuánto cuesta correrla** | 🔴 | S4. El costo sale de `/costs` y `docs/medicion-render.md` |
| Etiqueta de categoría en Builder Center: **#personal-expression** | 🔴 | Al crear el proyecto en Builder Center |
| App no publicada antes | ✅ | — |
| Participantes de 18+ con perfil en builder.aws.com, de un país no excluido | 🟡 | Inscritos: **Fernando (Chile) y Carli (Bolivia)**, los dos habilitados. **Argentina está excluida**, así que Matías colabora sin inscribirse ni recibir parte del premio. Aclararlo en el README y preguntarlo a AWS (ver `docs/premortem/`) |

### Cómo se juzga (25 % cada criterio)

| Criterio | Qué tenemos | Qué sumaría |
| --- | --- | --- |
| Innovación técnica y originalidad | Slide-sync (el modelo propone, el código valida), render en Lambda, marca tomada de las slides | Detección de quién habla con caras iluminadas (#13) |
| Calidad y ejecución (incluye un README que deje correr el código) | Tests, contratos, costos medidos | Pipeline de punta a punta funcionando en producción; README verificado por alguien que no lo escribió |
| Utilidad e impacto | Convierte una charla en clips, carrusel y mini-sitio sin editar | Que el jurado pueda probarlo: modo demo visible sin clave y una charla real procesada |
| Creatividad y narrativa | Encaja en "apps que ayudan a crear y compartir" | Video y artículo con una historia: la charla del meetup que nadie volvió a ver |

### Fechas

| Fecha | Qué |
| --- | --- |
| **13-01** | Se congela `main` (producción) |
| **14-01** | Enviamos |
| 15-01, 23:59 PST | Cierre (04:59 del 16-01 en Chile) |
| Semana del 18-01 | Gate 1: puntuación con IA y humanos; pasan 100 |
| Semana del 25-01 | Gate 2: jurado elige 50 finalistas |
| Semana del 01-02 | Los finalistas reciben comentarios y tienen **una semana para mejorar** (única ventana para tocar producción después del 13-01) |
| Semana del 08-02 | Gate 3: 10 ganadores, 2 por categoría |
| 12-02 | Termina el período de juicio (bases) |
| Semana del 22-02 | Anuncio. **La app tiene que seguir viva hasta acá** |

## 5. Próximos pasos (en orden)

1. Revisar y fusionar #4 → #9 → #13 → #14 y #10 en `dev`, probando cada uno en su URL.
2. Matías despliega el pipeline con CDK desde `dev` (`renderStackName=eco-clip-render`) y crea el Budget.
3. Fernando: pantalla de carga con ponentes y texto del cierre, protegida con clave del equipo, más un modo demo visible para el jurado.
4. Procesar la charla de Matías de punta a punta y mostrarla en `dev`.
5. Fusionar #12 para el primer deploy de producción, **antes del 13-01**, y verificarlo sin sesión y desde otra red.
6. Video, artículo, README corregido y proyecto en Builder Center con #personal-expression. Enviar el 14-01.
