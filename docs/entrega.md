# Entrega para Amplify Your Ideas

Qué hay que entregar, quién lo hace y cómo hacerlo para ganar. Basado en las bases oficiales (pestaña Reglas, actualizadas el 9-12-2026) y en lo que hicieron los ganadores de concursos anteriores de Amplify.

**Envío: 14-01-2027.** Cierre: 15-01 a las 23:59 PST (04:59 del 16-01 en Chile).
Participantes: Fernando y Carli (`docs/equipo.md`). Matías colabora sin participar.

## 1. Lo que exigen las bases (si falta algo, no se juzga)

| # | Requisito | Detalle exacto | Responsable propuesto | Estado |
| --- | --- | --- | --- | --- |
| 1 | App viva en Amplify, en la capa gratuita | URL pública que alcancen el jurado **y el sistema de puntuación con IA** al evaluar (ship gate, aprobado o reprobado) | Fernando | ✅ https://eco-clip.amplify.app, vigilada cada 6 h hasta el 1-03 |
| 2 | Skill de Amplify del Agent Toolkit **usada para construir** | Instalada y usada; prueba en `docs/agent-toolkit-proof.md` | Fernando + Carli | 🟡 Falta que Carli registre lo suyo y sumar capturas |
| 3 | Repo público en GitHub con licencia OSI y README | MIT ✅. El README tiene que dejar correr el código a otra persona | Fernando | 🟡 Pulir al final (sección 4) |
| 4 | Video | **Menos de 3 min**, **mención hablada** del concurso, **`#AWSAmplifyCompetition` al principio de la descripción**, público en YouTube (o Vimeo), sin marcas de terceros ni música con copyright sin permiso | Carli (edición) + Fernando (guion) | 🔴 |
| 5 | Artículo en Builder Center | **500+ palabras** con: (a) resumen, por qué importa y qué problema resuelve; (b) momento "ajá"; (c) consejo o recurso para la comunidad; (d) qué aprendimos y qué haríamos distinto; (e) **costo de correr la app**; (f) categoría; (g) **links a la app, el repo y el video** | Fernando (borrador) + Carli (revisión) | 🔴 |
| 6 | Categoría | Etiqueta **#personal-expression** en el proyecto y en el artículo | Fernando | 🔴 |
| 7 | Original y no publicada antes | ✅ | — | ✅ |
| 8 | Elegibilidad | 18+, perfil en builder.aws.com con el país correcto (Chile, Bolivia), coherente con LinkedIn | Fernando + Carli | 🟡 Cada uno revisa su perfil |

## 2. Cómo se juzga

Cuatro criterios de 25 %: innovación técnica y originalidad, calidad y ejecución, utilidad e impacto, creatividad y narrativa. **Empate:** gana el de más puntaje en innovación técnica.

## 3. Qué hicieron los ganadores anteriores (y qué copiar)

Ganadores verificados: [EchoDiary](https://dev.to/sidjs/echodiary-ai-powered-diary-with-aws-amplify-i9a) y [Voicemailer](https://dev.to/maludecks/bringing-voicemails-back-to-life-with-amplify-gen-2-27en) (DEV, Amplify Fullstack TypeScript Challenge 2024, [anuncio](https://dev.to/devteam/congrats-to-the-the-aws-amplify-fullstack-typescript-challenge-winners-1l37)), y [Kids Piggy App](https://rajeev.dev/new-years-promise-to-my-son) (Hashnode 2022, [ganadores](https://townhall.hashnode.com/aws-amplify-x-hashnode-hackathon-winners.md)).

- **La historia personal va primero.** Voicemailer arrancaba con un despido y Piggy con una promesa a un hijo. Nuestra historia: *las charlas de meetups que nadie vuelve a ver*.
- **Link en vivo arriba de todo**, con capturas o GIFs del flujo real.
- **Diagrama de arquitectura** y cada servicio nombrado con lo que hace. El jurado premió que EchoDiary "usó todas las integraciones".
- **Una experiencia con encanto.** EchoDiary tenía su mascota. Lo nuestro: la cara de quien habla se ilumina y el clip cierra con las redes de los ponentes.
- **Donde los ganadores fallaron, nosotros ganamos puntos.** Ninguno tenía video, tabla de costos ni un README útil (dos eran boilerplate). Las bases exigen las tres cosas: hacerlas bien nos diferencia.
- **Que la app siga viva.** EchoDiary apareció caído meses después. A nosotros nos dejaría fuera.

## 4. Checklist por pieza

### Video (2:30 a 2:45)
- [ ] 0:00–0:15: el problema en una frase y Eco-clip funcionando en pantalla. Nada de intro ni logos.
- [ ] Mención hablada: "Hicimos Eco-clip para el AWS Amplify Your Ideas Competition".
- [ ] 0:15–1:45: el flujo real en https://eco-clip.amplify.app: cargar la charla, ver el estado y ver los clips, el carrusel y el mini-sitio.
- [ ] 1:45–2:20: diagrama de arquitectura, servicios por nombre y **10 s de la skill de Amplify desplegando**.
- [ ] 2:20–2:40: costo por charla (`/costs`) y URL.
- [ ] Subtítulos, sin música con copyright y sin logos del meetup ni de terceros. Usar material propio o con permiso escrito.
- [ ] YouTube público, con la descripción empezando por `#AWSAmplifyCompetition`.

### Artículo (800 a 1.000 palabras, como los ganadores)
- [ ] Título con historia, por ejemplo: "La charla que nadie volvió a ver: cómo la convertimos en clips con Amplify".
- [ ] Primer párrafo con el problema personal.
- [ ] Demo: URL, repo, video y 3 GIFs o capturas con título.
- [ ] Cómo lo construimos: diagrama, qué hace cada servicio y una decisión difícil (el modelo propone, el código valida).
- [ ] Momento "ajá" (a), consejo para la comunidad (c), qué aprendimos y qué haríamos distinto (d).
- [ ] **Tabla de costos** (e): por charla y por mes, sacada de `/costs` y `docs/medicion-render.md`, con los supuestos.
- [ ] Categoría #personal-expression (f) y los 3 links (g).

### README
- [ ] Arriba: una línea de qué es, URL en vivo, video y un GIF.
- [ ] Diagrama, stack, cómo correrlo (`npm ci`, `npm run dev`, deploy), costos, prueba de la skill, equipo y licencia.
- [ ] Probado por alguien que no lo escribió: Carli o Matías lo siguen desde cero.

### Página principal (lo primero que ve el jurado)
- [ ] La propuesta de valor en una frase y una charla real procesada (antes → después).
- [ ] Demo usable sin registrarse. La carga es con clave del equipo; ver la sección 5.
- [ ] Carga rápida y viva hasta la semana del 22-02.

## 5. Carga con clave y jurado

La carga (`/nueva`) pide la clave del equipo, porque cada charla cuesta Transcribe, Bedrock y render en nuestra cuenta. Para que el jurado vea el valor sin clave:
- La home muestra charlas ya procesadas de punta a punta.
- El video muestra la carga en vivo.
- El artículo explica que la carga es para el equipo por costos, y que la demo completa es pública.

## 6. Fechas

| Fecha | Qué |
| --- | --- |
| 3-01 | Punto de corte: una charla real llegó a `DONE` en la cuenta A, o se recorta el alcance |
| 7-01 | Guion del video y borrador del artículo |
| 10-01 | Video grabado y artículo revisado por los dos participantes |
| 13-01 | Se congela `main` (producción) |
| **14-01** | **Envío** |
| 16-01 al 12-02 | Juicio (Gate 1: 100, Gate 2: 50 finalistas, una semana de revisiones, Gate 3: 10 ganadores) |
| Semana del 22-02 | Anuncio. La app sigue viva |
