# Premortem de Eco-clip para Amplify Your Ideas

Fecha: 25-12-2026. Fuente de las reglas: pestaña **Reglas** del concurso en AWS Builder Center (Terms and Conditions, última actualización 9-12-2026), leída el 25-12.

## Contexto

- **Qué es:** Eco-clip convierte una charla (video o audio + PDF de slides) en clips verticales con subtítulos, un carrusel y un mini-sitio, con la marca de las propias slides. Web en Amplify Gen 3; pipeline en Step Functions, Transcribe, Bedrock y HyperFrames en Lambda.
- **Para quién:** quien da charlas y quiere compartirlas. Categoría **#personal-expression** ("apps que ayudan a crear y compartir").
- **Éxito:** pasar el ship gate, entrar a los 100 semifinalistas, a los 50 finalistas y quedar entre los 2 de la categoría (15.000 o 5.000 USD).
- **Equipo inscrito:** Fernando (Chile) y Carli (Bolivia). Matías ayuda, pero **no participa**.

## Elegibilidad por país (verificado en las bases)

> Excluye a las personas que viven en Afghanistan, **Argentina**, Australia, Brazil, Brunei, Croatia, Hong Kong, Indonesia, Italy, Kuwait, Malta, Philippines, Portugal, Qatar, Thailand, Uruguay, Vietnam, Saudi Arabia, Singapore, Russia, Cuba, Iran, North Korea, Belarus, Crimea, DNR, LNR y Emiratos Árabes Unidos.

| Persona | País | ¿Puede participar? |
| --- | --- | --- |
| Fernando | Chile | ✅ Sí: Chile no está en la lista |
| Carli | Bolivia | ✅ Sí: Bolivia no está en la lista |
| Matías | Argentina | ❌ No: Argentina está excluida. Coincide con la decisión de que no participe |

Otras reglas que aplican al equipo: 18+, perfil en builder.aws.com, equipo de hasta 5, una entrada por persona o equipo, un solo premio por entrada (el equipo lo reparte). En la etapa de finalistas AWS verifica país, edad y empleo contra perfiles públicos (Builder Center, LinkedIn) y puede descalificar "en cualquier etapa, incluso después del anuncio" por residir en un país excluido o por "misrepresentation of identity or eligibility".

## Reglas que cambian el plan

1. **Ship gate (aprobado o reprobado, sin excepciones):** la app tiene que estar viva en Amplify y ser alcanzable por URL pública **en el momento de la evaluación**, por los jueces **y por el sistema de puntuación con IA**. El juicio va del 16-01 al 12-02. Los finalistas revisan durante una semana y la app tiene que seguir viva.
2. **Agent Toolkit:** "Install the AWS Agent Toolkit with the AWS Amplify skill and use it to build the application".
3. **Repo público con licencia OSI** (MIT: ✅, GitHub la detecta).
4. **Video:** menos de 3 minutos, **mención hablada del concurso**, **`#AWSAmplifyCompetition` al principio de la descripción**, público en YouTube, Vimeo, Facebook Video o Youku, y sin marcas de terceros ni música o material con copyright sin permiso.
5. **Artículo de 500+ palabras publicado en Builder Center**, con: (a) resumen y problema, (b) momento "ajá", (c) consejo para la comunidad, (d) qué aprendimos y qué haríamos distinto, (e) **costo de correr la app**, (f) categoría y (g) **links a la app, el repo y el video**.
6. **Desempate:** gana el de mayor puntaje en innovación técnica y originalidad.

## Premisa

Es 25 de junio de 2027. Eco-clip no ganó: o quedó fuera del juicio, o no pasó de los 100. Miramos hacia atrás para entender qué pasó.

## Razones del fracaso

### 1. El pipeline nunca funcionó de punta a punta y enviamos la demo estática

**La historia.** La cadena #4 → #9 → #13 → #14 quedó encadenada: cada PR dependía del anterior, y todos esperaban revisión en plenas fiestas. El #13 creció (ponentes, cierre, validaciones), el #14 tocaba los mismos archivos y los conflictos se comieron la primera semana de enero. Matías, que ya no participaba, tenía menos tiempo. El 10-01 todavía no había una charla procesada en AWS y la pantalla de carga no existía. Enviamos la demo estática con 3 clips hechos con FFmpeg. El jurado (y la IA) vio una web bonita que no hacía lo que el artículo prometía. "Craft and execution" y "usefulness" quedaron bajos y no entramos a los 100.

**La suposición.** Que cuatro PRs encadenados, revisados en serie durante las fiestas, iban a estar fusionados y desplegados con tiempo.

**Señales.** Al 3-01, `talks/<algo>.status.json` todavía no llegó a `DONE` en la cuenta A. Al 5-01, la cadena #4 → #14 todavía no está en `dev`.

### 2. Producción no estaba viva cuando nos evaluaron (ship gate)

**La historia.** Producción nunca se había desplegado. Fusionamos el #12 el 13-01 a la noche, apurados. El build falló por una variable o por el adaptador, y lo arreglamos el 14. Después, el 2-02, durante la semana de revisiones, alguien fusionó un cambio a `main` que rompió `/t/<slug>`. O Bedrock empezó a dar errores porque nadie miraba la cuenta, o un pico de pruebas del jurado agotó algo. La IA de puntuación encontró un 500 o una página vacía. El ship gate es aprobado o reprobado: quedamos fuera sin que nadie leyera el artículo.

**La suposición.** Que "está en `preview`" significa "va a estar viva en producción durante cuatro semanas sin que nadie la mire".

**Señales.** El primer deploy de producción todavía no existe al 30-12. No hay ningún chequeo automático de `/api/health` en producción.

### 3. Descalificación por elegibilidad: Matías aparece en todo

**La historia.** En la etapa de finalistas, AWS revisó el repo y los perfiles públicos. Matías (Argentina, país excluido) tenía commits en el pipeline, el CDK y el render, y era el orador de la charla de la demo. El README y el artículo no aclaraban que no participaba. Para un revisor, el equipo real incluía a alguien de un país excluido, inscrito con otros nombres: eso se parece a "misrepresentation of eligibility". Nos descalificaron, y las bases dicen que puede pasar "incluso después del anuncio".

**La suposición.** Que alcanza con que Matías no esté inscrito, aunque su trabajo y su cara estén en todo el proyecto sin ninguna aclaración.

**Señales.** El README no dice quién participa y quién colabora. Nadie preguntó a AWS en la pestaña "Debate" si se permiten colaboradores no inscritos.

### 4. La prueba del Agent Toolkit no convenció

**La historia.** Las bases piden instalar la skill "y usarla para construir la app". Nuestro `docs/agent-toolkit-proof.md` decía, con honestidad, que el `create` se hizo sin la skill. Las integraciones y los deploys sí, pero desde la máquina de Fernando y sin capturas. Carli construyó el rediseño con su agente y no lo registró, y los PRs de Matías no cuentan. Un juez vio "create sin skill" y lo tomó como requisito incumplido.

**La suposición.** Que un markdown con comandos alcanza como prueba de que se usó la skill.

**Señales.** No hay capturas en `docs/evidencia/` de una sesión del agente con la skill cargada. El video no muestra la skill.

### 5. El jurado y la IA no pudieron probar la idea

**La historia.** La carga quedó protegida con clave para que nadie gastara en la cuenta. Bien para los costos, mal para el juicio: el jurado entró, vio una charla de ejemplo y no pudo probar con la suya. La IA no supo que había un pipeline detrás. Procesar tarda minutos, y nadie iba a esperar. "Usefulness and impact" se juzgó solo por el video.

**La suposición.** Que el jurado va a entender el valor sin poder probarlo.

**Señales.** La home no dice en una frase qué hace la app ni muestra el resultado de una charla real (antes → después). No hay una forma pública y barata de probar.

### 6. Entrega apurada: video, artículo y README fallan en detalles de las bases

**La historia.** El video se grabó el 13-01. No tenía la mención hablada del concurso, la descripción no empezaba con `#AWSAmplifyCompetition` y salía el logo de un meetup de terceros. El artículo se publicó sin el costo de correr la app ni los links. El README pedía Docker y SAM, y decía que había un Budget que no existía. Cualquiera de esos detalles alcanzaba para no cumplir los requisitos.

**La suposición.** Que la entrega son "dos tardes" al final.

**Señales.** Al 7-01 no hay guion de video ni borrador del artículo.

### 7. Una cuenta sin presupuesto ni alertas durante cuatro semanas públicas

**La historia.** El Budget dependía del CDK del #4, que se fusionó tarde. Durante el juicio, algún bot o un juez curioso disparó cargas o llamadas, o quedó un trabajo de Transcribe en un bucle de reintentos. Nadie se enteró hasta la factura. Peor: para cortar el gasto alguien apagó algo y la app dejó de estar viva.

**La suposición.** Que el gasto va a ser bajo porque las mediciones dicen centavos por charla.

**Señales.** `aws budgets describe-budgets` no muestra `eco-clip` al 31-12.

### 8. Material de terceros en la demo y en el video

**La historia.** La charla de ejemplo era de un meetup de AWS User Group Argentina: sus logos, los oradores, la marca del grupo en los clips. Las bases prohíben marcas de terceros en el video sin permiso. Teníamos el permiso de Mateo para su cara, pero nada escrito del grupo ni de quien filmó el meetup.

**La suposición.** Que, como es material "nuestro" del meetup, se puede usar sin permiso explícito.

**Señales.** No existe `docs/material-prueba.md` con el permiso de cada persona y del dueño del video.

## Síntesis

- **El más probable:** el número 1, pipeline sin terminar y demo estática. Depende de una cadena de PRs en serie durante las fiestas, con un colaborador que ya no participa.
- **El más peligroso:** el número 3, descalificación por elegibilidad, porque puede ocurrir hasta después de ganar. El número 2 (ship gate) le sigue de cerca: es reprobar sin que nadie lea nada.
- **La suposición escondida:** que el jurado va a evaluar lo que construimos. En realidad evalúa lo que **puede ver** en una URL viva, un video de 3 minutos y un artículo, y lo verifica contra perfiles públicos.

## Plan revisado (concreto)

1. **Esta semana, elegibilidad.** Crear `docs/equipo.md`: participantes Fernando (Chile) y Carli (Bolivia); Matías como colaborador de código abierto, **no inscrito y sin parte del premio**. Lo mismo en el README. Preguntar en la pestaña "Debate" del concurso si se permiten colaboradores no inscritos, y guardar la respuesta. Fernando y Carli dejan el país correcto en Builder Center y LinkedIn.
2. **Antes del 30-12, producción viva.** Fusionar el #12 con lo que ya está en `dev` (demo estática + `/costs` + `/health`) para que producción exista y tenga URL. Después cada merge a `main` agrega funciones. Programar un chequeo diario de `/api/health` en producción hasta el 28-02.
3. **3-01, punto de corte del pipeline.** Si al 3-01 una charla no llegó a `DONE` en la cuenta A, se congela el alcance: carga simple (MP4 + PDF + bullets) sin ponentes ni cierre, y el #13 y el #14 quedan para la semana de revisiones de finalistas.
4. **Revisar en paralelo, no en serie.** Fusionar el #4 y el #9 en `dev` esta semana aunque el #13 siga en borrador. Cada PR se revisa en su URL de preview en 24 h como máximo.
5. **Demo para el jurado.** Una home que diga en una frase qué hace, con una charla real ya procesada (antes → después) y un botón "Probar" con una charla de muestra que se procesa con un límite (por ejemplo 3 por día) en lugar de una clave.
6. **Agent Toolkit con pruebas.** Desde hoy, todo deploy e integración se hace con la skill cargada y con captura. Carli también registra lo suyo. En el video, 10 segundos de la skill desplegando a producción.
7. **Budget ahora**, sin esperar al #4: 10 USD con alerta por email.
8. **Entrega desde el 7-01:** guion del video y borrador del artículo, con la lista de las bases como checklist. Material propio o con permiso escrito.

## Checklist antes de enviar (14-01)

- [ ] `curl` a la URL de producción devuelve 200, sin sesión y desde otra red, y el chequeo diario está programado hasta el 28-02.
- [ ] `docs/equipo.md` y el README dicen quién participa (Fernando, Carli) y que Matías es colaborador no inscrito; respuesta de AWS guardada.
- [ ] Video < 3 min: mención hablada del concurso, `#AWSAmplifyCompetition` al principio de la descripción, público, sin marcas de terceros ni música con copyright.
- [ ] Artículo en Builder Center con los 7 puntos (a–g), incluidos el costo y los 3 links, y la etiqueta #personal-expression.
- [ ] `docs/agent-toolkit-proof.md` con capturas de la skill usada para construir y desplegar; Budget de 10 USD activo.
