# Arquitectura de Eco-clip

Dos vistas: lo que **está desplegado hoy** (verificado el 14-12-2026) y la **arquitectura objetivo** del MVP (propuesta).
Región `us-east-1`, cuenta 730335553338. Evidencia de cada componente en `docs/estado-actual.md`; formatos de datos en `docs/contracts.md`.

![Estado actual verificado](arquitectura/estado-actual.png)

![Arquitectura objetivo del MVP](arquitectura/objetivo.png)

Fuentes editables en draw.io: `docs/arquitectura/estado-actual.drawio` y `docs/arquitectura/objetivo.drawio`.
Se generan con `python3 -I scripts/diagramas_arquitectura.py docs/arquitectura`. Si cambia la arquitectura, editá el script, regenerá y exportá los PNG (el comando está en el encabezado del script).

Los diagramas Mermaid de abajo cuentan lo mismo en texto, para revisar los cambios en un diff.

## 1. Estado actual (verificado)

Lo único que corre es el frontend en Amplify `preview`. El pipeline está escrito, pero nunca se desplegó.

```mermaid
flowchart LR
    users(["Visitantes y jueces"])
    dev(["Equipo con AWS CLI"])

    subgraph aws["AWS · us-east-1"]
        subgraph amp["DESPLEGADO · Amplify Gen 3 · app eco-clip"]
            prev["Amplify Hosting<br/>preview · Next.js 16.5.1<br/>deploy 5vuqohww51"]
            prod["production<br/>sin deploy"]
            role["IAM rol preview<br/>Scoped, sin integraciones"]
        end

        subgraph sup["DESPLEGADO · apoyo creado a mano"]
            s3[("S3 eco-clip-media-730335553338<br/>raw/ transcripts/ vocab/<br/>lifecycle 30 días")]
            tr["Transcribe<br/>vocabulario eco-clip-agentcore-es<br/>3 trabajos COMPLETED"]
        end

        bed["Bedrock<br/>Nova 2 Lite y Ergo OK desde la CLI<br/>Claude y GPT sin acceso"]

        subgraph pipe["IMPLEMENTADO SIN DESPLIEGUE · pipeline/"]
            evb["EventBridge<br/>eco-clip-manifest-uploaded"]
            sfn["Step Functions<br/>eco-clip-pipeline"]
            lss["Lambda<br/>eco-clip-slidesync"]
        end

        subgraph prop["PROPUESTO SIN IMPLEMENTACIÓN"]
            render["Lambda render HyperFrames"]
            db[("Backend Amplify<br/>Postgres + auth")]
            budget["Budget 10 USD"]
        end
    end

    users -->|HTTPS 200| prev
    prev --- role
    role -.->|"InvokeModel DENEGADO"| bed
    dev -->|pruebas día 1| s3
    dev -->|pruebas día 1| tr
    dev -->|pruebas día 1| bed
    tr <--> s3
    evb -.-> sfn -.-> lss -.-> bed

    classDef ok fill:#e8f5e9,stroke:#2E7D32,color:#1b1b1b
    classDef nodeploy fill:#fff3e0,stroke:#ED7100,stroke-dasharray:5 5,color:#1b1b1b
    classDef proposed fill:#f5f5f5,stroke:#8A8A8A,stroke-dasharray:5 5,color:#555
    classDef warn fill:#ffebee,stroke:#D32F2F,color:#1b1b1b
    class prev,s3,tr,bed ok
    class evb,sfn,lss nodeploy
    class render,db,budget,prod proposed
    class role warn
```

Lectura rápida:

| Color | Significado |
| --- | --- |
| Verde | Desplegado y verificado |
| Naranja punteado | Implementado sin despliegue |
| Gris punteado | Propuesto sin implementación |
| Rojo | Desplegado pero con una falla conocida |

## 2. Arquitectura objetivo del MVP (propuesta)

```mermaid
flowchart LR
    speaker(["Speaker o equipo<br/>MP4 compu + MP4 celular + PDF"])
    yt(["YouTube<br/>experimento, fuera del MVP"])

    subgraph aws["AWS · us-east-1"]
        subgraph fe["Amplify Gen 3 · propuesta: Fernando"]
            web["Amplify Hosting · Next.js<br/>carga, estado, clips, /t/slug<br/>modo demo con data/*.json"]
            integ["Integraciones S3 + Bedrock<br/>rol Scoped"]
            db[("Backend Postgres + auth<br/>tabla files con RLS · S1")]
        end

        s3[("S3 eco-clip-media<br/>raw/ jobs/ transcripts/<br/>talks/ renders/")]

        subgraph pipe["Pipeline · propuesta: Matías orquesta, Carli workers"]
            evb["EventBridge<br/>Object Created en jobs/"]
            sfn["Step Functions<br/>eco-clip-pipeline"]
            tr["Transcribe<br/>+ vocabulario de las slides"]
            lss["Lambda slide-sync<br/>modelo propone, código decide"]
            bed["Bedrock<br/>modelFor(tarea)"]
            render["Lambda render HyperFrames<br/>Map, 1 invocación por clip"]
        end

        subgraph ops["Operación"]
            cw["CloudWatch<br/>logs + alarma TIMED_OUT"]
            budget["Budget 10 USD"]
            ce["Cost Explorer<br/>costo medido por charla"]
        end
    end

    speaker -->|1. sube MP4 + PDF| web
    yt -.->|embed, solo con acceso autorizado| web
    web --- integ
    web --- db
    web -->|2. raw/ + jobs/talkId/manifest.json| s3
    s3 -->|3. evento| evb --> sfn
    sfn -->|4| tr -->|transcripts/| s3
    sfn -->|5| lss <-->|Converse| bed
    lss -->|talks/talkId.json| s3
    sfn -->|6. Map| render -->|renders/ + clips.fileKey| s3
    s3 -->|7. status.json + talks/*.json| web
    sfn -.-> cw
```

## 3. Ciclo de vida de un trabajo

```mermaid
sequenceDiagram
    autonumber
    actor S as Speaker
    participant W as Web (Amplify)
    participant B as S3
    participant E as EventBridge
    participant F as Step Functions
    participant T as Transcribe
    participant L as Lambda slide-sync
    participant M as Bedrock
    participant R as Lambda render (Map)

    S->>W: Sube MP4 + PDF
    W->>B: raw/talkId/* (URL prefirmada)
    W->>B: jobs/talkId/manifest.json
    B->>E: Object Created
    E->>F: StartExecution
    F->>F: ValidarManifiesto (si falla, ManifiestoInvalido sin gastar)
    F->>B: talks/talkId.status.json = RUNNING
    F->>T: StartTranscriptionJob
    loop cada 20 s
        F->>T: GetTranscriptionJob
    end
    T->>B: transcripts/talkId/transcribe.json
    F->>L: Invoke (bucket, manifestKey, transcriptKey)
    L->>M: Converse (propuesta de slide-sync)
    M-->>L: JSON de índices
    L->>L: validate() y, si falla, fallback proporcional
    L->>B: talks/talkId.json
    F->>R: Map por clip (contrato 6)
    R->>B: renders/talkId/clipId.mp4
    F->>B: status.json = DONE (o FAILED / TIMED_OUT)
    W->>B: Lee status.json y talks/talkId.json
    W-->>S: Clips, carrusel y mini-sitio
```

## 4. Límites que fija la arquitectura

| Regla | Motivo |
| --- | --- |
| Nada de render ni transcripción en rutas de Next.js | Amplify corta a los 60 s |
| La web no llama a Step Functions; lee `status.json` en S3 | Un solo canal de estado, y la demo funciona sin backend |
| El modelo propone, el código decide | `validate()` + fallback determinista en `lib/slidesync.ts` |
| Un modelo por tarea con `modelFor()` | La comparación de S1 cambia solo variables |
| Render solo con HyperFrames | Decisión del 14-12 (`docs/decisiones.md`). Remotion solo en `docs/plan-b.md` |
| La demo y el mini-sitio leen JSON estático | Tienen que andar del 16-01 al 12-02 con el backend pausado |
| `us-east-1` en todo | `docs/decisiones.md` |

## 5. Recurso existente: proyecto `videos-AI` (local, de Fernando)

Ruta: `~/dev/proyectos/videos-AI`. Es un entorno de edición local con el MCP `ffmpeg-mcp-video-editor`, FFmpeg completo (con libass), Whisper `small` sin conexión y MediaPipe para detectar rostros.
Se verificó el 13-12 con videos verticales 1080×1920 para Instagram. Su configuración está en `CONFIGURACION.md` de ese proyecto.

| Lo que trae | Dónde sirve en Eco-clip | Límite |
| --- | --- | --- |
| Encuadre `cara` (sigue el rostro con MediaPipe) | Escenario "presentador separado": recortar a 9:16 la grabación del celular | Falla dentro del sandbox `srt` (su limitación 16) |
| Encuadre `completo` (cuadro entero sobre fondo desenfocado) | Escenario "slides visibles": grabación de la compu | — |
| Whisper local con palabras y tiempos | Transcribir sin costo mientras se arman fixtures y tests | No reemplaza a Transcribe en el pipeline. Sirve para comparar la calidad con el vocabulario técnico |
| Subtítulos cortos tipo Reels (`pipeline_reels_prueba.py`) | Referencia para agrupar palabras en subtítulos | El motor de render del producto es HyperFrames |
| Perfil de exportación 1080×1920, H.264 High, `+faststart` | Parámetros de salida de los clips | — |

Propuesta: que Carli lo use para **normalizar y preparar** el material de las dos grabaciones (recorte, extracción de audio, comparación de encuadre) y para generar fixtures.
Usarlo como motor de render iría contra la decisión de HyperFrames: eso requiere un acuerdo del equipo.
El proyecto no está en el repo de Eco-clip. Si se reutiliza, hay que copiar los scripts y anotar de dónde vienen, sin copiar `originales/` ni modelos.
