# Mediciones de modelos y costo (14 y 15 de diciembre de 2026)

Cuenta 447924811196, us-east-1. Material de prueba: una charla pública en inglés de 18 min 33 s (audio de 1.112 s). Es material de terceros,
se usó solo para esta prueba y **no está en el repo**. Los 12 bullets son frases literales del discurso, repartidas en toda la charla:
es una cota optimista, porque las slides reales parafrasean.

## Amazon Transcribe (batch, `en-US`)

Terminó en 25 s para 1.112 s de audio. 2.570 palabras con tiempo, confianza media 0,956, 42 palabras (1,6 %) bajo 0,5.
Precio verificado con la AWS Pricing API (`transcribe`, `USE1-TranscribeAudio`): 0,0001 USD por segundo = 0,006 USD por minuto. La prueba costó 0,111 USD.

## Slide-sync con el código de este repo (`buildPrompt` + `buildTalk` + llamada de la Lambda)

Mismo transcript y mismos 12 bullets. "A 2 palabras o menos" = el cue cae a 2 palabras o menos de la palabra real.

| Modelo | Corridas | Cues del modelo | A 2 palabras o menos | Salida (tokens) | Latencia | Costo por corrida (18 min) |
| --- | --- | --- | --- | --- | --- | --- |
| Nova 2 Lite (`temperature` 0) | 4 | 11 de 12 (un bullet fuera de orden, reparado) | 9 de 12, idéntico en las 4 | 503 | 2,7 a 4,7 s | 0,005 USD |
| Ergo 1.0, techo de 64.000 tokens | 4 | 12 de 12 | 12 de 12 | 8.693 / 13.291 / 28.100 / 33.741 | 21 a 78 s | 0,05 a 0,13 USD |
| Ergo 1.0, techo de 16.000 tokens | 3 | 12 / 0 / 12 de 12 | 12 / (fallback) / 12 | 5.744 / 16.000 / 6.234 | 15 a 41 s | 0,04 a 0,07 USD |

Lo que salió de esta prueba:

1. **Ergo rechaza `temperature`.** La Lambda enviaba `temperature: 0` y Ergo respondía `ValidationException`; el código lo atrapaba y caía al reparto uniforme sin avisar. Con Ergo como modelo por defecto, el slide-sync habría sido siempre el reparto uniforme. Se corrige con `inferenceConfigFor`.
2. **El razonamiento de Ergo varía mucho** con la misma entrada: de 5.700 a 33.700 tokens de salida. Con 8.000 de techo se queda sin texto; con 16.000 falló 1 de 3 corridas por truncamiento. Con 64.000 (Ergo acepta hasta 128.000) acertó las 4 veces. Se cobra solo lo usado, pero el costo y la latencia tienen cola larga.
3. **Mi primera medición era demasiado optimista.** Con un prompt propio y un techo de 16.000, Ergo usó unos 1.300 tokens de salida (0,024 USD, 4 a 6 s) en 4 corridas. Con el prompt de `buildPrompt`, el mismo modelo usa 4 a 25 veces más. Es el número de arriba el que vale.
4. **Nova 2 Lite es determinista con `temperature` 0** y 10 a 25 veces más barata, pero ubicó mal un bullet (`s3/b7`) de forma sistemática. Con el validador anterior (todo o nada) esas 4 corridas habrían caído por completo al reparto uniforme; con `repair()` se conservan 11 de 12 cues.

## Escalado a una charla de 45 min (estimación, no medido)

Entrada x2,4 y salida entre x1,5 y x2,4. Ergo: unos 0,10 a 0,35 USD y hasta ~190 s en la cola larga, por eso la Lambda pasa a 300 s de timeout. Nova 2 Lite: unos 0,013 USD.

## Claude y GPT

`AccessDeniedException: not available for this account` con los perfiles `us.` y `global.`. Se aceptó el acuerdo de Marketplace de Haiku 5.5 (solo cobro por uso, 0,11 / 0,55 USD por millón de tokens) y el estado pasó a `AVAILABLE`, pero la llamada siguió denegada durante 3 minutos de reintentos. Causa sin resolver: es un bloqueo de la cuenta; el mensaje remite a Ventas de AWS. Sonnet 5.5 y GPT-5.5 no se probaron.

## Pendiente

- Voto a ciegas del guion (Ergo contra Nova), con 3 charlas del equipo y sus PDF reales con bullets parafraseados.
- Costo real del render con HyperFrames en Lambda (hoy 0,32 a 0,40 USD estimado, sin medir).
