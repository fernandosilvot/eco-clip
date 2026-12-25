# Plan hasta el cierre (actualizado el 14 de diciembre de 2026)

Cierre: 15 de enero de 2027 a las 23:59 PT (04:59 del 16 en Chile). Se envía el 14. Quedan 32 días con Navidad y Año Nuevo en medio, así que el plan original de 5 semanas se comprime: la S0 empezó tarde y termina el 16.

| Semana | A: producto y Amplify | B: pipeline IA | C: render | Hito verificable |
| --- | --- | --- | --- | --- |
| S0 · 14 a 16 dic | Repo público, Agent Toolkit con la skill de Amplify y su captura, `create` y URL viva en `preview` con la demo estática, Budget de 10 USD | Desbloquear Claude y GPT en Marketplace o quedarse con Ergo; primera llamada con JSON schema; Transcribe sobre 2 min de audio | `hyperframes lambda deploy --concurrency=8`, render del ejemplo oficial y costo medido | URL viva en el formulario, 3 servicios probados |
| S1 · 17 a 23 dic | Auth, tabla `files` con RLS, URL prefirmada, polling de jobs | Lambda dispatcher; Step Functions con Transcribe, Bedrock y fan-out de render; `brand.json` desde el PDF | Plantilla de clip con captions y slide de fondo | Un audio real vuelve como clip con subtítulos sincronizados |
| S2 · 24 a 30 dic (media capacidad) | Mini-sitio `/t/<slug>` con OG image | Mapa slide-palabra real con validación y fallback | Plantilla slide-sync, reel 16:9, carrusel PDF | Demo de punta a punta con la charla semilla |
| S3 · 31 dic a 6 ene | Pulido visual, accesibilidad AA, `/health` profundo | Rate limit, retries, manejo de 429 y 503 | Segundo tema visual, render en menos de 2 min | 5 charlas reales procesadas sin intervención |
| S4 · 7 a 11 ene | README final, artículo de 500+ palabras | Costos medidos en Cost Explorer | Video de menos de 3 min en YouTube | Artículo revisado por los tres, video publicado |
| S5 · 12 a 15 ene | 13: congelar `production`. 14: enviar. 15: monitorear | Verificar sin login y desde otra red | Lifecycle del bucket hasta el 12 de febrero | Envío el 14 |

Del 16 de enero al 12 de febrero: alguien abre la app cada 2 días y corre `npm run day1` (revisa el backend y lo reactiva con `aws amplifygen3 backend resume` si hace falta).

## Entregables y criterios de aceptación

Estado real al 14-12 en `docs/estado-actual.md`. Responsables **propuestos** en `docs/reparto-equipo.md` (sin confirmar). Contratos en `docs/contracts.md`.
Un criterio sin prueba ejecutada queda como PENDIENTE, aunque el código exista.

### S0 (hasta el 16-12)

| Entregable | Responsable propuesto | Criterio de aceptación | Estado al 14-12 |
| --- | --- | --- | --- |
| Diagnóstico y base compartida | Fernando | Existen `estado-actual.md`, `contracts.md` y `reparto-equipo.md` con evidencia por componente | Hecho, falta que el equipo lo revise |
| URL viva en `preview` | Fernando | `curl /` → 200 y `/api/health` → `ok` | Hecho |
| Agent Toolkit con la skill `aws-amplify` | Fernando | `aws agent-toolkit list-installed-skills` la lista; `docs/agent-toolkit-proof.md` completo con captura | PENDIENTE |
| Integraciones S3 y Bedrock en `preview` | Matías | `integration list` muestra las dos; `/api/health?deep=1` → `ok` con Nova 2 Lite | PENDIENTE (cambio de IAM: aprobación) |
| Budget de 10 USD | Matías | `aws budgets describe-budgets` lo lista con alerta por email | PENDIENTE |
| Material de prueba | Matías (compromiso expresado) | Dos grabaciones y el PDF en `raw/<talkId>/`; cada archivo registrado con su escenario en `docs/material-prueba.md` | PENDIENTE |
| HyperFrames en Lambda | Carli | Render del ejemplo oficial en Lambda con su tiempo y costo medidos | HECHO el 21-12 en la cuenta de Carli (x86, 2 GB): clip de 39 s en 39 s por 0,004 USD; 8 clips en 86 s sin video y 321 s con video. Pendiente arm64 y más memoria: `docs/medicion-render.md` |
| Acceso a Claude o GPT | Matías | `npm run day1` responde OK, o queda la decisión escrita de seguir con Nova/Ergo | PENDIENTE |

### S1 (17 al 23-12)

| Entregable | Responsable propuesto | Criterio de aceptación |
| --- | --- | --- |
| Pipeline desplegado | Matías | Subir `pipeline/examples/charla-agentcore.manifest.json` a `jobs/` termina en `talks/charla-agentcore.status.json` con `DONE`; un manifiesto inválido termina en `ManifiestoInvalido` sin crear trabajos de Transcribe |
| Disparador con worker simulado | Matías | La state machine llama a un worker falso que devuelve el contrato 6, sin HyperFrames |
| Timeout y fallos visibles | Matías | Una ejecución que falla o pasa el timeout deja `status.json` en `FAILED` o `TIMED_OUT`, nunca en `RUNNING` |
| Fixture del material autorizado | Carli | Transcripción real en `tests/fixtures/` (menos de 1 MB) y un test que la usa |
| Slide-sync con material real | Carli | `npm test` pasa; con el fixture, los cues son monótonos y cada bullet cae a 2 palabras o menos de la marca manual en al menos el 80 % de los casos (o queda documentado por qué no) |
| Comparación de modelos | Carli | Tabla con JSON válido, slide-sync, latencia y costo por modelo (ver más abajo), corrida sobre las 3 charlas |
| Carga y estado del trabajo en la web | Fernando | Desde `preview`, subir MP4 + PDF crea `jobs/<talkId>/manifest.json` y la página muestra RUNNING → DONE leyendo `status.json` |
| Plantilla de clip con captions | Carli | Un clip vertical renderizado con HyperFrames a partir de `talks/<talkId>.json` |

### S2 a S5

| Entregable | Responsable propuesto | Criterio de aceptación |
| --- | --- | --- |
| Mini-sitio con OG image | Fernando | `/t/<slug>` muestra la imagen correcta al compartir el link y funciona con el backend pausado |
| Fan-out de render | Matías + Carli | Map con `MaxConcurrency`; 8 clips de una charla de 45 min en menos de 2 min |
| Carrusel PDF | Carli + Fernando | PDF descargable con la marca de la charla |
| `/costs` con datos medidos | Fernando (vista) + Carli (datos) | Muestra el contrato 7 con fuente `medido` o `calculado` y sus supuestos |
| 5 charlas sin intervención | Equipo | 5 manifiestos procesados de punta a punta sin tocar nada a mano |
| Experimento YouTube | Carli | `docs/experimento-youtube.md` con el mecanismo autorizado evaluado y el veredicto viable / no viable. No bloquea el envío |
| Congelamiento | Equipo | Nadie despliega a `production` desde el 13-01 |
| Lifecycle del bucket | Matías | Ningún objeto necesario para la evaluación se borra antes del 12-02 |

## Pruebas del día 1 (punto 4 de Matías)

Resultado del 14 de diciembre, cuenta usada para la prueba, us-east-1:

| Modelo | Resultado |
| --- | --- |
| `us.anthropic.claude-sonnet-5-5` | AccessDeniedException: "not available for this account" |
| `us.anthropic.claude-haiku-5-5` | AccessDeniedException: "not available for this account" |
| `us.openai.gpt-5.5` | AccessDeniedException: "not available for this account" |
| `us.amazon.nova-2-lite-v1:0` | OK, 387 ms, entrada texto, imagen y video |
| `us.amazon.ergo-1.0` | OK, 855 ms, solo texto. Con `maxTokens` 20 el razonamiento se come todo y no hay texto; con 400 responde bien |

Pendiente: habilitar el acceso a Claude y GPT en Bedrock (consola, Model access o Marketplace) en la cuenta del equipo y repetir con `npm run day1`. Mientras tanto, `BEDROCK_MODEL_ID_*=us.amazon.nova-2-lite-v1:0` o `us.amazon.ergo-1.0` dejan todo funcionando.

## Comparación de modelos en S1 (propuesta del 14-12, 14:45)

Candidatos: Nova 2 Lite, Ergo 1.0 y Claude Haiku 5.5 (más Sonnet 5.5 si se habilita). Se corren con 3 charlas reales y el mismo prompt, cambiando solo `BEDROCK_MODEL_ID_*`.

| Métrica | Cómo se mide |
| --- | --- |
| JSON válido | % de respuestas que pasan el schema sin reintento |
| Slide-sync | % de bullets que `validate()` acepta y que caen a 2 palabras o menos de la marca manual |
| Calidad de los momentos | Voto a ciegas de los tres sobre los 6 a 8 momentos de cada modelo |
| Tiempo | `metrics.latencyMs` de Converse |
| Costo | `usage` × precio de `lib/models.ts` |

Gana el que mejor salga en el total. Si gana Ergo, que solo lee texto, las slides que son imagen se mandan a Nova 2 Lite.

Datos verificados con `aws bedrock get-foundation-model` el 14-12: Nova 2 Lite acepta texto, imagen y video; Claude Haiku 5.5, Sonnet 5.5 y GPT-5.5 aceptan texto e imagen; Ergo solo texto. Precios en us-east-1 por millón de tokens: Nova 2 Lite 0,33 / 2,75; Ergo 1,10 / 3,30; Haiku 5.5 0,10 / 0,50 (tarifa de Anthropic, confirmar en Bedrock).

## Hallazgo: marca desde slides que son imágenes (14-12)

Probado con la charla 1 (AWS AI User Group Argentina, AgentCore, 13 slides). El PDF no trae texto ni colores vectoriales: cada página es una imagen con una capa de OCR invisible (fuente `Glyphless`). Leer el PDF como vectores (`scripts/extract_brand.py`) no sirve para estos casos: da colores por defecto y el texto del OCR viene aproximado.

Lo que sí funcionó, sobre los píxeles de cada página:

| Token | Valor | Cómo |
| --- | --- | --- |
| bg | `#0b1320` | Color dominante tras reducir a 12 colores |
| fg | `#e7e4df` | Dominante claro |
| accent | `#fc9c0c` | Conteo de píxeles saturados (el texto fino se pierde al reducir colores) |
| accent2 | `#549ccc` | Ídem |
| muted | `#61696f` | Dominante intermedio |

Las fuentes no se pueden leer de una imagen. Opciones: pedirle a un modelo con visión (Nova 2 Lite o Haiku 5.5, no Ergo) que clasifique el estilo y elegir la más parecida de una lista curada, o dejar que la speaker la elija. Esto suma un caso de prueba a la comparación de modelos.

Consecuencia para el producto: el pipeline de marca necesita las dos rutas (vectores si existen, píxeles si no), y el slide-sync no puede depender del texto del PDF: conviene que el modelo con visión lea los bullets de la imagen de la slide.

## Prueba 6: Transcribe con la charla 1 (14-12)

Muestra de 2 min (minuto 53:00 del video del Meetup #2 de AWS AI Argentina), `es-US`, separación de 2 hablantes, bucket privado en us-east-1. Terminó en 37 s y costó unos 0,01 USD.

| Resultado | Valor |
| --- | --- |
| Palabras | 297 (149 por minuto) |
| Confianza media | 0,883; 31 palabras bajo 0,6 |
| Hablantes | 2 detectados (spk_1 habla 76 s, spk_0 16 s) |
| Parser y subtítulos del repo | Funcionan con la salida real: 82 grupos de 1 a 4 palabras |

Hallazgos:

- **Los términos técnicos salen mal:** "AgentCore" → "Asian" / "Ascord", "API" → "a". Arreglo: armar un vocabulario personalizado de Transcribe con las palabras de las propias slides (AgentCore, Harness, Gateway, Identity, MCP, API, Bedrock). Otra función que sale de las slides.
- **Los cambios de slide se dicen en voz alta:** "pasar a la siguiente diapositiva" a los 57,7 s y 100,9 s, y "pasa una más" a los 66,3 s. Son anclas gratis para el slide-sync: marcan los bordes de cada slide antes de pedirle nada al modelo.
- **Los primeros 25 s son la transición del meetup** ("podemos arrancar" a los 25,6 s). Hay que recortar el inicio, o dejar que el modelo elija dónde empieza la charla.
- **La descarga trajo 40:45 en vez de ~50 min:** hay un paquete dañado al final. Confirmar con la transcripción completa dónde termina la charla.
