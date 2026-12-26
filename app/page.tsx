import Link from "next/link";
import ClipVideo from "@/components/ClipVideo";
import { AGENTCORE_TALK } from "@/lib/demo";
import { SCENARIOS, scenario } from "@/lib/costs";

const REPO = "https://github.com/fernandosilvot/eco-clip";

const fmtUsd = (n: number, d = 2) => n.toFixed(d).replace(".", ",");
const fmtTime = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function Home() {
  const talk = AGENTCORE_TALK;
  const m = talk.meta;
  const usd = m
    ? ((m.slidesync.inputTokens * 0.33 + m.slidesync.outputTokens * 2.75) / 1_000_000).toFixed(4).replace(".", ",")
    : null;

  // Antes → después con los datos reales de la demo.
  const talkSeconds = Math.max(talk.words[talk.words.length - 1].end, ...talk.clips.map((c) => c.end));
  const clipSeconds = talk.clips.map((c) => c.end - c.start);
  // Costo por charla de 45 min: el escenario más barato que tenga todos los precios (detalle en /costs).
  const totals = SCENARIOS.map((sc) => scenario(sc.script, sc.cheap)).filter((s) => s.known).map((s) => s.total);
  const minCost = totals.length ? Math.min(...totals) : null;

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div>
          <p className="eyebrow">Para quien dio una charla y no tiene tiempo de recortarla</p>
          <h1 id="hero-title">Tu charla sigue sonando.</h1>
          <p className="lead">
            Las charlas de los meetups se graban y casi nadie las vuelve a ver: duran una hora, son horizontales y quien
            las dio no tiene tiempo de recortarlas.
          </p>
          <p className="lead">
            <strong>Eco-clip convierte tus slides y el audio de tu charla en clips verticales con subtítulos, un carrusel y
            un mini-sitio</strong>, con cada bullet apareciendo en la palabra exacta en que lo dices.
          </p>
          <div className="cta-row">
            <Link href="/probar" className="cta">
              Probar con tus slides
            </Link>
            <Link href={`/t/${talk.slug}`} className="cta ghost">
              Ver una charla procesada
            </Link>
          </div>
          <p className="note">Sin registro y sin clave. La prueba corre en tu navegador y no cuesta nada.</p>
        </div>
        <ClipVideo talk={talk} clipId={talk.clips[0].id} />
      </section>

      <section aria-labelledby="ba-title">
        <h2 id="ba-title">Antes → después, con una charla real</h2>
        <p className="note">
          <em>{talk.title}</em>, de {talk.speaker} en el {talk.event}. {m?.source}
        </p>
        <div className="before-after">
          <div className="ba-card">
            <h3>Antes</h3>
            <p className="big">{fmtTime(talkSeconds)} min de video horizontal</p>
            <ul>
              <li>Un tramo de la grabación de un meetup, que casi nadie mira entera</li>
              <li>Slides que no se leen en un teléfono</li>
              <li>{talk.slides.length} slides y un PDF que solo vio la sala</li>
            </ul>
          </div>
          <div className="arrow" aria-hidden="true">
            →
          </div>
          <div className="ba-card">
            <h3>Después</h3>
            <p className="big">
              {talk.clips.length} clips 9:16 · carrusel de {talk.carousel.length} · mini-sitio
            </p>
            <ul>
              <li>
                Clips de {clipSeconds.map((s) => Math.round(s)).join(", ")} s con subtítulos palabra a palabra, listos para Reels,
                TikTok o Shorts
              </li>
              <li>Bullets sincronizados con la voz y colores sacados de las propias slides</li>
              <li>
                <Link href={`/t/${talk.slug}`}>Un link para compartir con todo junto →</Link>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="clips-title">
        <h2 id="clips-title">Más clips de esta charla</h2>
        <p className="note">MP4 verticales 9:16 renderizados con HyperFrames a partir de los mismos datos.</p>
        <div className="grid3">
          {talk.clips.slice(1).map((c) => (
            <div key={c.id} className="card">
              <ClipVideo talk={talk} clipId={c.id} />
              <h3>{c.title}</h3>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="how-title">
        <h2 id="how-title">Cómo funciona</h2>
        <ol className="how">
          <li>
            <h3>Subes slides y audio</h3>
            <p>El PDF de tus slides (o los bullets en texto) y el video o audio de la charla, directo a Amazon S3.</p>
            <span className="tag soon">Carga con clave del equipo</span>
          </li>
          <li>
            <h3>Se transcribe tu voz</h3>
            <p>Amazon Transcribe marca el segundo exacto de cada palabra, con un vocabulario armado con tus slides.</p>
            <span className="tag live">Usado en la charla demo</span>
          </li>
          <li>
            <h3>Cada bullet encuentra su palabra</h3>
            <p>
              Amazon Bedrock propone en qué palabra empieza cada bullet. El código valida la propuesta y, si falla, reparte por
              tiempo: el modelo propone, el código decide.
            </p>
            <span className="tag live">Usado en la charla demo</span>
          </li>
          <li>
            <h3>Salen los clips</h3>
            <p>HyperFrames renderiza los MP4 9:16 en AWS Lambda y el mini-sitio se publica en Amplify Hosting.</p>
            <span className="tag live">Render en Lambda probado</span>
          </li>
        </ol>
        <p className="note">
          Lo que está en vivo hoy: esta web en Amplify Hosting, la charla demo procesada con Transcribe, Bedrock y HyperFrames,
          y el render de prueba en Lambda. El pipeline automático de punta a punta (Step Functions) está en construcción: por
          eso la carga es solo para el equipo. Mientras tanto, <Link href="/probar">prueba la vista previa con tus slides</Link>.
        </p>
      </section>

      <section aria-labelledby="arch-title" className="arch">
        <h2 id="arch-title">Arquitectura en AWS</h2>
        <ul className="services">
          <li><strong>AWS Amplify Gen 3:</strong> hosting de Next.js, integraciones con S3 y Bedrock.</li>
          <li><strong>Amazon S3:</strong> slides, audio, transcripciones, charlas y renders.</li>
          <li><strong>AWS Step Functions:</strong> orquestará el pipeline con reintentos (en construcción).</li>
          <li><strong>Amazon Transcribe:</strong> palabras con su tiempo exacto.</li>
          <li><strong>Amazon Bedrock:</strong> slide-sync y guion con la Converse API, un modelo por tarea.</li>
          <li><strong>AWS Lambda + HyperFrames:</strong> render de los clips en paralelo.</li>
        </ul>
        <figure>
          <a href="/arquitectura.png">
            <img
              src="/arquitectura.png"
              width={2564}
              height={1625}
              loading="lazy"
              alt="Diagrama de la arquitectura objetivo: la web en Amplify sube slides y audio a S3; un evento inicia Step Functions, que llama a Amazon Transcribe, a una Lambda de slide-sync con Amazon Bedrock y a Lambdas de render con HyperFrames; los resultados vuelven a S3 y la web los muestra."
            />
          </a>
          <figcaption className="note">Arquitectura objetivo del MVP (clic para ampliar). Parte está desplegada y parte en construcción, como se indica arriba.</figcaption>
        </figure>
        <p>
          <Link href="/costs">
            Costo por charla de 45 minutos{minCost != null ? `: desde ${fmtUsd(minCost)} USD` : ""} →
          </Link>
        </p>
      </section>

      {m && (
        <section aria-labelledby="tech-title">
          <details className="tech">
            <summary id="tech-title">De dónde sale cada dato de la charla demo</summary>
            <table>
              <tbody>
                <tr>
                  <th>Audio</th>
                  <td>{m.source}</td>
                </tr>
                <tr>
                  <th>Transcripción</th>
                  <td>
                    Amazon Transcribe ({m.transcribe.language}) con tiempo por palabra y un vocabulario armado con las palabras
                    de las slides. {m.transcribe.corrections} correcciones revisadas a mano (&ldquo;Asian Core&rdquo; →
                    AgentCore).
                  </td>
                </tr>
                <tr>
                  <th>Slide-sync</th>
                  <td>
                    <code>{m.slidesync.model}</code> propuso en qué palabra empieza cada bullet en{" "}
                    {(m.slidesync.latencyMs / 1000).toFixed(1).replace(".", ",")} s{usd && <> (≈ {usd} USD)</>}. El código lo
                    validó:{" "}
                    {m.slidesync.validationErrors.length === 0
                      ? "todos los índices existen y van en orden."
                      : `${m.slidesync.validationErrors.length} problemas (${m.slidesync.validationErrors.join("; ")}): los bullets afectados se repartieron por tiempo y el resto se respetó.`}
                  </td>
                </tr>
                <tr>
                  <th>Cambios de slide</th>
                  <td>Detectados en la voz: &ldquo;pasa una más&rdquo;, &ldquo;siguiente diapositiva&rdquo;.</td>
                </tr>
                <tr>
                  <th>Marca</th>
                  <td>
                    Las slides del PDF son imágenes, así que los colores salen de los píxeles: fondo{" "}
                    <code>{talk.brand.colors.bg}</code>, texto <code>{talk.brand.colors.fg}</code>, acento{" "}
                    <code>{talk.brand.colors.accent}</code>.
                  </td>
                </tr>
              </tbody>
            </table>
          </details>
        </section>
      )}

      <section aria-labelledby="links-title">
        <h2 id="links-title">Links</h2>
        <ul className="links">
          <li>
            <a href={REPO}>Código en GitHub (MIT)</a>
          </li>
          <li>
            <Link href="/probar">Probar con tus slides</Link>
          </li>
          <li>
            <Link href="/costs">Costos</Link>
          </li>
          <li>
            <span className="soon-text">Video de la demo: próximamente</span>
          </li>
          <li>
            <span className="soon-text">Artículo en AWS Builder Center: próximamente</span>
          </li>
        </ul>
      </section>
    </>
  );
}
