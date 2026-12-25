# Medición: render de clips con HyperFrames en Lambda (21-12-2026)

Responsable: Carli. Entregable de S0 de `docs/plan.md` ("Render del ejemplo oficial en Lambda con su tiempo y costo medidos").
Se corrió en la cuenta de experimentos de Carli, no en la cuenta A del equipo. No se tocó `production`.

## Veredicto

**Viable.** HyperFrames 0.10.58 renderizó en Lambda un clip vertical de 39,4 s (1080×1920, 30 fps, 1.183 fotogramas) con subtítulos y slide-sync, sin errores, en 39 s y por menos de 0,005 USD.
Con la configuración que permitió esta cuenta (x86, 2 GB), **el objetivo "8 clips en menos de 2 min" se cumple sin video de fondo (86 s) y no se cumple con video fuente más audio (321 s)**. Con el video de fondo cada clip usó 2.036 de 2.048 MB, al borde de quedarse sin memoria.
El costo medido es entre 4 y 14 veces menor que la estimación de `lib/costs.ts`.

## Qué se midió

Clip `c1` de `data/charla-agentcore.json` (39,4 s). Los proyectos se generan con `render/build-clip-project.mjs`.

| Variante | Qué contiene |
| --- | --- |
| Solo | Fondo de la marca, gancho, 3 bullets que aparecen en su palabra, 28 subtítulos por palabra, animaciones GSAP. Sin video ni audio. |
| Con video | Lo anterior sobre el video fuente de 2 min (854×480), recortado a 9:16, con su audio. |

Entorno: AWS Lambda x86_64 con `@sparticuz/chromium`, 2.048 MB, `us-east-1`, stack creado con `hyperframes lambda deploy --video-arch x86_64`, Step Functions Plan → Map → Assemble.

## Resultados

| Prueba | Tiempo | Costo medido | Notas |
| --- | --- | --- | --- |
| Local en Mac de Carli (12 núcleos), solo | 9 s | 0 | Referencia. La primera corrida tardó 6 min 52 s porque descargó Chrome |
| Lambda, 1 clip solo, troceo automático | 39 s | 0,0043 USD (Lambda 0,0037 + Step Functions 0,0006) | 8 invocaciones: 4 trozos de ~27 s en paralelo |
| Lambda, 1 clip solo, 1 trozo | 72 s | 0,0027 USD | 5 invocaciones |
| Lambda, 1 clip con video, troceo automático | 77 s | 0,0105 USD | 8 invocaciones, MP4 de 7,3 MB con audio |
| **Lambda, 8 clips solos en paralelo, 1 trozo cada uno** | **86 s** (de 76 a 86 s por clip) | **~0,023 USD** (Lambda 0,018 + Step Functions ~0,005) | Los 8 terminaron bien. ~0,003 USD por clip |
| **Lambda, 8 clips con video en paralelo, 1 trozo cada uno** | **321 s** (de 272 a 321 s por clip) | **~0,083 USD** (Lambda 0,078 + Step Functions ~0,005) | Los 8 terminaron bien. ~0,010 USD por clip. Memoria máxima 2.036 de 2.048 MB |

Todo el experimento (27 ejecuciones, 142 invocaciones, 4.000 s facturados) costó **0,13 USD de Lambda y ~0,02 USD de Step Functions**. El costo de Lambda sale de las líneas `REPORT` de CloudWatch con `render/costo_lambda_cloudwatch.py` (precio x86 de 0,0000166667 USD por GB-s) y coincide con lo que reporta el CLI. No incluye S3, CloudWatch Logs ni transferencia.

Los videos de salida se verificaron: H.264 1080×1920, 30 fps, 1.183 fotogramas, y con audio AAC en la variante con video.
Fotograma de la variante sola (izquierda) y con video (derecha): [`docs/evidencia/render-lambda-fotograma-solo-vs-video.png`](evidencia/render-lambda-fotograma-solo-vs-video.png).

## Comparación con la estimación actual

| Concepto | `lib/costs.ts` | Medido |
| --- | --- | --- |
| 8 clips de una charla | 0,32 USD (8 × ~0,04) | 0,023 USD sin video; 0,083 USD con video |
| Reel de 1.800 fotogramas | ~0,08 USD | **No medido** (PENDIENTE) |

Proyección, no medición: a 10 GB cada trozo tendría ~5 veces más CPU y la tanda con video bajaría de 2 min. Hay que medirlo en cuanto una cuenta lo permita.

## Hallazgos que cambian el plan

1. **La cuenta de Carli limita Lambda a 3.008 MB y a 10 ejecuciones simultáneas.** El primer despliegue con 10.240 MB (el valor por defecto) falló con `MemorySize ... less than or equal to 3008` y CloudFormation lo revirtió. El template de HyperFrames solo acepta 2.048, 3.072, 4.096, ..., 10.240, así que el único valor posible fue **2.048 MB**. Antes de contar con 10 GB hay que comprobar `aws lambda get-account-settings` en la **cuenta A** (730335553338) y, si hace falta, pedir aumento de cuota. Con 10 ejecuciones simultáneas, 8 clips en paralelo caben solo con 1 trozo por clip.
2. **Un clip con video de fondo es memoria y CPU intensivo.** Con 2 GB llegó a 2.036 MB usados. No dejar esa configuración en producción sin probar más memoria.
3. **Registrar el timeline.** Una composición sin `window.__timelines` da un error de lint y, sin `data-no-timeline`, el renderizador espera hasta 45 s por render. El generador siempre registra el timeline GSAP.
4. **El despliegue con la imagen arm64 (el valor por defecto) no se probó.** Exige bajar 396 MB desde GitHub (a la velocidad de esta conexión, unos 25 minutos), subirlos a un repositorio ECR y tener Docker. Se midió solo x86. Falta comparar el costo y el tiempo en arm64 (PENDIENTE).
5. **Lo que `lambda destroy` deja atrás.** Un bucket S3 con `Retain` (un despliegue fallido también deja el suyo), el grupo de logs `/aws/lambda/hyperframes-render` y el ZIP de 132 MB en el bucket de artefactos de SAM. Hay que borrarlos a mano. Para esta medición se borraron y se verificó que no queda stack, función, máquina de estados, bucket, rol ni logs.
6. **Descargas pesadas.** Instalar el CLI trae unos 700 MB y el primer render local baja Chrome (~240 MB). El handler de Lambda (132 MB) se baja una vez desde GitHub y queda en caché.
7. **El recorte automático 16:9 → 9:16 al centro corta la diapositiva y la cara** (ver el fotograma). El escenario real necesita el encuadre por escenario de `docs/arquitectura.md`, no un `object-fit: cover`.

## Qué no se midió

- Reel 16:9 de 1.800 fotogramas, carrusel PDF y segundo tema visual.
- Charla de 45 minutos: el material de prueba tiene 2 minutos.
- Arm64 con imagen de contenedor, y memorias de 3 GB o más.
- Render desde un worker de Step Functions del pipeline: aquí se usó el stack propio de HyperFrames.
- S3, CloudWatch Logs y transferencia en el costo.
- Plantilla final del clip: la de esta medición es mínima (sin Remotion ni skills de diseño). Los costos de una plantilla más pesada pueden ser mayores.

## Siguientes pasos propuestos

1. Matías: decidir si el worker de render usa el stack de HyperFrames (`hyperframes lambda deploy` / `HyperframesRenderStack` de CDK) o la state machine propia (`docs/contracts.md`, contrato 6). El stack de HyperFrames ya hace plan, trozos y ensamblado.
2. Fernando o Matías: ejecutar `aws lambda get-account-settings` en la cuenta A y avisar de memoria máxima y concurrencia.
3. Carli: repetir con 4–10 GB y arm64 cuando la cuenta A lo permita, y medir el reel de 1.800 fotogramas.
4. Fernando: actualizar `lib/costs.ts` con estos valores y la fuente `medido`.

## Cómo reproducirlo

Ver `render/README.md`.
