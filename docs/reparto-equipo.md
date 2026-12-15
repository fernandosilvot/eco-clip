# Reparto del equipo

> **Estado: PROPUESTA, pendiente de confirmación por los tres integrantes.**
> Solo la columna "Compromiso expresado" refleja lo que cada integrante ya dijo que hará.
> El resto se confirma en la próxima reunión. Después de acordarlo, se cambia este aviso por la fecha y quiénes lo aprobaron.

## Compromisos expresados vs. responsabilidades propuestas

| Integrante | Compromiso expresado | Rol propuesto (a confirmar) |
| --- | --- | --- |
| Fernando | Preparar las bases del proyecto | Base compartida y frontend |
| Matías | Ayudar con arquitectura. Preparar el material audiovisual de prueba, el PDF y los enlaces | Arquitectura AWS y orquestación |
| Carli | Definió la captura desde dos dispositivos. Propuso probar archivos originales y enlaces de YouTube | Procesamiento multimedia e IA |

Las bases de Fernando tienen un alcance acotado: este diagnóstico, los contratos y las instrucciones para correr el proyecto.
Después, cada integrante implementa, prueba y documenta su propia área. La integración final tiene un responsable por componente, no una sola persona.

## Áreas propuestas

### Fernando: base compartida y frontend

| Responsabilidad | Archivos principales |
| --- | --- |
| Diagnóstico y documentación inicial | `docs/estado-actual.md`, `docs/contracts.md`, este archivo |
| Carga de MP4 y PDF y consulta de trabajos (lee el contrato 3) | `app/`, `components/` |
| Visualización de clips, carrusel y mini-sitio `/t/<slug>` (lee el contrato 4) | `app/t/`, `components/ClipPlayer.tsx`, `components/ClipVideo.tsx` |
| Modo demo estático que funcione con el backend pausado | `lib/demo.ts`, `data/` |
| `/costs` con los datos del contrato 7 | `app/costs/`, `lib/costs.ts` |

Primer entregable: diagnóstico verificable (hecho), frontend ejecutable con datos de ejemplo (hecho: `npm run dev`), lista de puntos de integración (abajo) e instrucciones (`docs/estado-actual.md`, sección "Cómo correr el proyecto").

### Matías: arquitectura AWS y orquestación

| Responsabilidad | Archivos principales |
| --- | --- |
| Revisar `docs/estado-actual.md` y completar lo que esté PENDIENTE DE VERIFICACIÓN | `docs/estado-actual.md` |
| Plantillas y deploy del pipeline | `pipeline/template.yaml`, `pipeline/deploy.sh`, `pipeline/statemachine.asl.json` |
| Disparador de manifiestos, estados y recuperación ante fallos (incluye el timeout) | `pipeline/statemachine.asl.json` |
| Idempotencia y reintentos acotados | idem |
| Integraciones de Amplify (S3, Bedrock) y variables | Comandos `aws amplifygen3 integration` / `var` |
| Material de prueba (compromiso expresado) | `docs/material-prueba.md` |

Primer entregable: diagrama basado en recursos verificados, lista de infraestructura pendiente, contrato de trabajos acordado (contratos 1 a 3) y prueba del disparador con un worker simulado (una Lambda o un estado `Pass` que devuelva el contrato 6 sin renderizar).

### Carli: procesamiento multimedia e IA

| Responsabilidad | Archivos principales |
| --- | --- |
| Normalización de materiales y contrato de entrada (contrato 8) | `docs/material-prueba.md`, `scripts/` |
| Transcripción y sus adaptadores | `lib/slidesync.ts` (`wordsFromTranscribe`), `pipeline/src/` |
| Slide-sync con validación determinista y fallback | `lib/slidesync.ts`, `pipeline/src/talk-builder.ts`, `tests/` |
| Render con HyperFrames (contrato 6) | carpeta nueva, por ejemplo `render/` |
| Registro de consumo y costos (contrato 7) | `lib/models.ts`, `lib/costs.ts` |
| Comparación de las dos grabaciones (audio y encuadre) | `docs/material-prueba.md` |
| Experimento de YouTube, separado del MVP | `docs/experimento-youtube.md` |

Primer entregable: contrato de entrada multimedia, fixture del material autorizado en `tests/fixtures/`, prueba local de slide-sync con ese fixture y resultado reproducible (comando + salida esperada).

Recurso disponible: el proyecto local `videos-AI` de Fernando (encuadre por rostro, Whisper local, subtítulos cortos) sirve para preparar el material y los fixtures. Ver `docs/arquitectura.md`, sección 5.

## Dependencias

```
Matías: material de prueba ──► Carli: fixture y slide-sync real ──► Fernando: vista con datos reales
Matías: pipeline desplegado ──► Carli: worker de render en Lambda ──► Fernando: clips desde S3
Contratos 2 y 3 acordados  ──► Fernando: carga y estado del trabajo
Contrato 7 acordado        ──► Fernando: /costs con datos medidos
```

Nadie tiene que esperar: mientras tanto, cada uno avanza con `data/charla-agentcore.json` y `pipeline/examples/charla-agentcore.manifest.json` como fixtures.

## Puntos de integración pendientes

| # | Punto | Productor → consumidor | Bloqueo actual |
| --- | --- | --- | --- |
| 1 | Carga del manifiesto en `jobs/` desde la web | Fernando → Matías | Falta la integración S3 en Amplify (cambio de IAM) |
| 2 | Lectura de `status.json` y `talks/*.json` desde la web | Matías → Fernando | Idem, y el pipeline sin desplegar |
| 3 | Llamadas a Bedrock desde la web | Carli → Fernando | Falta la integración Bedrock y las variables `BEDROCK_MODEL_ID_*` |
| 4 | Paso de render en la state machine | Carli → Matías | No existe el worker de HyperFrames |
| 5 | Costos medidos en `/costs` | Carli → Fernando | Contrato 7 sin acordar |
| 6 | Ampliación del manifiesto para dos dispositivos | Carli + Matías → Fernando | Material sin recibir |

## Reglas de coordinación

- Una rama o worktree por integrante: `fernando/<tema>`, `matias/<tema>`, `carli/<tema>`. Nada directo a `main`.
- Cada tarea tiene un responsable y un revisor distinto. Revisores propuestos: Fernando revisa a Carli, Carli revisa a Matías, Matías revisa a Fernando.
- Los contratos se acuerdan antes de conectar componentes. Un cambio incompatible en un contrato VIGENTE se avisa antes de implementarlo.
- **Archivos compartidos**: antes de modificarlos, se reservan en la tabla de abajo. Son `lib/models.ts`, `lib/slidesync.ts`, `lib/demo.ts` (tipo `Talk`), `package.json`, `CLAUDE.md`, `docs/contracts.md` y `docs/plan.md`.
- Operaciones protegidas (`deploy -e production`, `app delete`, `local reset`, cambios de IAM, `deploy:pipeline`): requieren aprobación explícita y escrita del equipo antes de ejecutarlas.
- Desde el 13-01 nadie toca `production` salvo en la semana de revisiones.
- Región `us-east-1` en todo.

### Reserva de archivos compartidos

| Archivo | Reservado por | Desde | Motivo |
| --- | --- | --- | --- |
| `lib/models.ts`, `lib/slidesync.ts`, `CLAUDE.md` | Carli | 15-12-2026 | PR `carli/modelos-ergo-nova`: modelos por defecto, `inferenceConfigFor` y reparación por bullet. Se libera al fusionar |

### Plantilla de entrega (va en la descripción de cada PR)

```markdown
## Alcance
Archivos modificados y qué cambia.

## Pruebas
Comandos ejecutados y resultado. Lo que no se probó lleva la etiqueta PENDIENTE.

## Dependencias y bloqueos

## Costo y aprobaciones
Impacto económico con sus supuestos. Operaciones protegidas que necesitan aprobación.
```

## Sesiones de Claude Code

Cada integrante abre su sesión con el prompt del equipo, completando:

```
Integrante: FERNANDO | MATIAS | CARLI
Solicitud: <tarea concreta>
```

La sesión lee `CLAUDE.md`, `docs/estado-actual.md`, `docs/contracts.md` y este archivo antes de cambiar nada.
