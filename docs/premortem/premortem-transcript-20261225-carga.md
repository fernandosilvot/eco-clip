# Premortem 2 de Eco-clip: pantalla de carga con clave (PR #16) y "¿con esto se gana?"

Fecha: 25-12-2026. Actualiza el premortem de la mañana (`premortem-transcript-20261225-1034.md`); no repite sus riesgos salvo para decir qué cambió.

## Qué cambió desde el premortem anterior

| Riesgo del premortem 1 | Estado al 25-12 por la tarde |
| --- | --- |
| 2. Producción no viva (ship gate) | **Resuelto en lo esencial.** https://eco-clip.amplify.app en 200 y vigilancia cada 6 h hasta el 1-03 |
| 3. Elegibilidad (Matías) | **Mitigado.** `docs/equipo.md` y el README lo dicen. Falta la pregunta en "Debate" |
| 1. Pipeline sin terminar | **Igual, y ahora más visible**: el PR #16 abre una puerta (la carga) que hoy lleva a "En cola" para siempre |
| 5. El jurado no puede probar la idea | **Igual.** El PR #16 lo resuelve para el equipo, no para el jurado |
| 7. Sin Budget | Igual (depende del CDK del #4) |
| 4, 6, 8 | Sin cambios |

Hechos nuevos que pesan: PR #16 apunta a `dev` (no a `main`), E2E 18/18 en su preview; el layout agrega "Cargar charla (equipo)" al menú de todas las páginas; `/nueva` dice "Solo para el equipo"; `/estado/<id>` en `DONE` enlaza a `/t/<id>`, que hoy solo sirve charlas estáticas (404 para las nuevas). El README describe "Login y base de proyectos (Postgres + Better Auth)", que no existe en el código, y apunta a `/t/charla-demo` cuando la ruta viva es `/t/charla-agentcore`.

## Contexto

- **Qué es:** Eco-clip convierte una charla (audio o video + PDF) en clips verticales con slide-sync, carrusel y mini-sitio con la marca de las slides.
- **Para quién:** speakers de meetups. Categoría #personal-expression. Lo evalúan jueces humanos y un sistema de puntuación con IA que entra por la URL.
- **Éxito:** pasar el ship gate, top 100, top 50 y quedar entre los 2 de la categoría.

## Premisa

Es la semana del 22-02-2027. Eco-clip no está en la lista de ganadores. Pasó el ship gate, pero quedó entre los 100 y no llegó a los 10. Miramos atrás.

## Razones del fracaso

### A. La puerta cerrada en el menú: el jurado y la IA leyeron "la función principal está bloqueada"

**La historia.** El #16 se fusionó a `dev` y luego a `main` con el resto. Desde ese día cada página mostraba "Cargar charla (equipo)" en el menú. El sistema de puntuación con IA recorrió los links: la home promete "Subes el PDF de tus slides y el audio... en un paso recibes clips", y el único lugar donde se sube algo dice "Solo para el equipo" y pide una clave. Su resumen para el jurado fue algo como "la funcionalidad central no está disponible para usuarios; la demo es contenido pregenerado". Los jueces humanos hicieron lo mismo: clic en el menú, formulario largo, clave, salida. Nadie lee la sección 5 de `docs/entrega.md`. En "Utilidad e impacto" y "Calidad y ejecución" sacamos notas medias. El problema no fue la clave (proteger costos es correcto); fue mostrarla como el camino principal sin ofrecer nada que el jurado sí pudiera hacer.

**La suposición.** Que el jurado entiende el valor viendo un resultado ya hecho, y que una clave visible se interpreta como "cuidamos costos" y no como "no funciona".

**Señales.** (1) Pedirle a un modelo (Nova o Claude) que lea solo la URL de producción y conteste "¿qué puede hacer un usuario aquí?": si dice "ver una demo" y no "probar con mis slides", el problema está. (2) En la preview, el menú tiene más links a cosas que el jurado no puede usar que a cosas que sí.

### B. El pipeline no llegó y la carga terminó siendo un callejón sin salida

**La historia.** El 3-01 la cadena #4 → #9 → #13 → #14 seguía sin desplegarse: el CDK depende de Matías, que no participa y tiene menos tiempo en fiestas, y los PRs se revisaron en serie. Grabamos el video el 10-01 igual: subimos la charla en `/nueva`, el estado quedó en "En cola" y cortamos ahí, con los clips de la demo estática como "resultado". En el artículo no pudimos escribir el "momento ajá" con una charla real de punta a punta. Peor: un juez finalista, en la semana de revisiones, pidió ver una charla nueva procesada y no teníamos ninguna. El #16 tenía E2E 18/18, pero probaba hasta escribir el manifiesto, no hasta tener clips.

**La suposición.** Que la parte difícil era la pantalla de carga; la difícil es que algo procese lo que se carga, y depende de alguien que no está inscrito.

**Señales.** (1) Al 30-12 no hay ninguna ejecución de la state machine en la cuenta A (`aws stepfunctions list-executions` vacío). (2) Al 3-01 ningún `talks/<id>.status.json` llegó a `DONE`. Si pasa (2), se activa el recorte de alcance del premortem 1, sin discusión.

### C. La home se parece a una ficha técnica, no a la historia de un ganador

**La historia.** El jurado abrió la home: "Para quien dio una charla y no tiene tiempo", un clip que se reproduce y una tabla "De dónde sale cada dato" con tokens, `Asian Core → AgentCore` y colores hex. Es honesto y técnico, pero no cuenta por qué existe. Los ganadores que estudiamos (Voicemailer, Kids Piggy, EchoDiary) abrían con una historia personal, el link vivo arriba, capturas del flujo, un diagrama y algo con encanto. Nuestra home no tenía historia ("la charla del meetup que nadie volvió a ver"), ni antes → después (30 min de audio y un PDF → 3 clips), ni diagrama, ni links al video, al repo y al artículo. "Cómo funciona" describía subida a S3, Step Functions y publicación como si estuvieran vivos. En "Creatividad y narrativa" quedamos promedio, y la IA marcó que lo descrito no coincidía con lo que se podía usar.

**La suposición.** Que lo técnico (slide-sync validado) habla solo, y que la narrativa vive en el video y el artículo, no en la app.

**Señales.** (1) Una persona ajena (no Matías) mira la home 10 segundos y no puede decir el problema en una frase. (2) La home no tiene un solo link a repo, video o artículo.

### D. Lo que dice el README no es lo que hay: la IA lo comparó

**La historia.** "Calidad y ejecución" incluye que el README deje correr el proyecto. El nuestro describía login con Postgres y Better Auth (no existe), `/t/charla-demo` (404), Sonnet 5.5 por defecto (producción usa Nova 2 Lite), un Budget "creado por el CDK" (no existe), y pedía Docker y SAM para correr la web. El sistema con IA, que lee repo y app, encontró contradicciones baratas de detectar. Cada una por sí sola es menor; juntas dicen "proyecto sin terminar".

**La suposición.** Que el README se "pule al final", cuando el final es la semana del video y del artículo.

**Señales.** (1) `curl -s -o /dev/null -w "%{http_code}" https://eco-clip.amplify.app/t/charla-demo` devuelve 404. (2) Hay filas en la tabla de arquitectura del README sin código en el repo.

### E. Lo innovador lo hizo quien no participa

**La historia.** En el artículo y el video tuvimos que explicar la innovación técnica (pipeline, render en la state machine, imágenes desde el PDF). Casi todo eso estaba en PRs de Matías (#4, #9, #14). Lo contamos en primera persona plural y un revisor de finalistas cruzó los commits con `docs/equipo.md`. No fue descalificación, pero sí una pregunta incómoda en la semana de revisiones y, en el desempate (que va por innovación técnica), una nota más baja porque lo nuestro "propio" era la web y el clip.

**La suposición.** Que alcanza con declarar al colaborador; también hay que poder mostrar que lo que se juzga como innovación lo hicieron los inscritos.

**Señales.** (1) Al 5-01, el despliegue del CDK sigue en manos de Matías y no de Fernando o Carli. (2) En el guion del video, la parte técnica describe sobre todo código de PRs de Matías.

## Síntesis

- **El más probable: B.** El pipeline no desplegado arrastra a A y C: sin él, la carga es un callejón y la home no puede mostrar "antes → después" con una charla nueva.
- **El más peligroso: A.** Es silencioso: la app está viva, pasamos el ship gate, y aun así la IA y los jueces concluyen "la función principal está bloqueada". Afecta dos criterios (utilidad y calidad), el 50 % de la nota.
- **La suposición escondida:** que "viva y alcanzable" equivale a "probable". El ship gate se pasa con un 200; ganar exige que alguien sin clave pueda **hacer algo con sus propios datos** en menos de un minuto.

## Respuesta a las tres preguntas

1. **¿La clave perjudica "utilidad" y la evaluación por IA?** La clave en sí, no: es la decisión correcta para costos. Lo que perjudica es mostrarla en el menú como el camino principal y no ofrecer nada que el jurado pueda probar. **Sin clave, el jurado debería ver:** (a) en la home, la historia y un antes → después; (b) un modo "Probar" sin costo en AWS: escribir título y bullets (el editor de slides del #16 ya existe), elegir color o subir un PDF para sacar los colores en el navegador, y ver el clip con su texto sincronizado sobre el audio de la demo, usando el mismo `ClipVideo`; (c) un texto corto que diga: "procesar una charla nueva cuesta Transcribe, Bedrock y render; por eso la carga completa usa una clave del equipo. Esto es lo que produce:" y la charla real.
2. **Riesgo del pipeline no desplegado:** alto y en el camino crítico. Sin él no hay video creíble, ni "ajá" en el artículo, ni respuesta si un finalista pide ver una charla nueva. El 3-01 sigue siendo el corte.
3. **Home frente a ganadores:** tiene el clip vivo arriba (bien) y es honesta, pero falta historia, antes → después, diagrama, links a video/repo/artículo y una acción para el visitante. La tabla técnica debería bajar o pasar a un desplegable.

## Plan revisado (concreto)

1. **Hoy, en el PR #16:** sacar "Cargar charla (equipo)" del menú principal y dejarlo como link chico en el pie. En `/estado`, cambiar el texto de "En cola" para que no prometa algo que no pasa.
2. **Antes de pasar `dev` → `main` con el #16:** que `/estado` no enlace a `/t/<id>` hasta que `/t` lea charlas de S3, o que esa ruta exista.
3. **Esta semana:** página `/probar` sin clave y sin AWS (editor de bullets + color/PDF → vista previa del clip en el navegador). Link "Probar con tus slides" en el hero.
4. **Esta semana:** home con la historia en dos líneas arriba, antes → después, diagrama (ya está `docs/arquitectura.md`), y links a repo, video y artículo (los últimos dos se completan el 10-01).
5. **Antes del 30-12:** Fernando o Carli despliegan el CDK del #4 con Matías al lado, no Matías solo. Además del Budget, eso deja la innovación técnica en manos de los inscritos.
6. **3-01:** si ninguna charla llegó a `DONE`, recorte: carga simple, sin ponentes ni PDF a imagen, y video con lo que ande de punta a punta.
7. **Antes del 7-01:** corregir el README (quitar Postgres/Better Auth, `/t/charla-agentcore`, modelos reales, Budget real o "pendiente", requisitos de la web sin Docker/SAM).

## Checklist antes de promover a producción y antes de enviar

- [ ] Un modelo que lee solo la URL de producción responde "puedo probar con mis propias slides" sin mencionar una clave como bloqueo.
- [ ] Desde la home, sin clave, un visitante hace algo con sus propios datos en menos de 60 s.
- [ ] Una charla nueva cargada en `/nueva` llegó a `DONE` en la cuenta A y su `/t/<id>` responde 200.
- [ ] Cada fila del README tiene código o recurso que la respalde; ningún link del README da 404.
- [ ] `UPLOAD_KEY` es aleatoria y de 32+ caracteres (la API no tiene límite de intentos).

## Veredicto

**APROBADO para fusionar el PR #16 en `dev`**, con dos cambios chicos en el mismo PR:

1. `app/layout.tsx`: quitar "Cargar charla (equipo)" del menú principal (pasarlo al pie o dejar `/nueva` sin link).
2. `components/JobStatus.tsx`: en `QUEUED`, en vez de "El pipeline todavía no informó un estado", decir "Recibimos los archivos. El procesamiento empieza en unos minutos; puedes cerrar esta página y volver con este link."

**NO APROBADO para pasar a producción (`dev` → `main`)** hasta que se cumplan: (a) existe `/probar` o un modo equivalente sin clave enlazado desde la home; (b) `/estado` no enlaza a un `/t/<id>` que da 404.

El código del PR es sólido (validación compartida cliente-servidor, subida directa a S3, `If-None-Match`, CORS acotado, E2E 18/18). Lo que falla es el producto alrededor, no el PR.

## ¿Con esto se gana? No todavía. Lo que falta, en orden

1. **Pipeline de punta a punta en la cuenta A** con una charla real en `DONE` (corte 3-01), desplegado por Fernando o Carli.
2. **Algo que el jurado pueda probar sin clave** (`/probar`) y la carga fuera del menú principal.
3. **Home con la historia de los ganadores:** problema personal, antes → después, diagrama y links a video, repo y artículo.
4. **README sin contradicciones** con lo que hay (Postgres, ruta de demo, modelos, Budget).
5. **Video y artículo** con la checklist de `docs/entrega.md` (mención hablada, hashtag, costos, 3 links) y la skill de Amplify en pantalla.
6. **Budget de 10 USD** y la pregunta en "Debate" sobre colaboradores no inscritos.

Nota de método: las investigaciones por razón (A–E) se hicieron en este mismo hilo, no con subagentes en paralelo, porque se pidió un premortem corto sobre un cambio acotado.
