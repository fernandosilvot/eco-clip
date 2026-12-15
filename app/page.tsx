import Link from "next/link";
import ClipVideo from "@/components/ClipVideo";
import { AGENTCORE_TALK } from "@/lib/demo";

export default function Home() {
  const talk = AGENTCORE_TALK;
  const m = talk.meta;
  const usd = m
    ? ((m.slidesync.inputTokens * 0.33 + m.slidesync.outputTokens * 2.75) / 1_000_000).toFixed(4).replace(".", ",")
    : null;

  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">Para quien dio una charla y no tiene tiempo</p>
          <h1>Tu charla sigue sonando en redes.</h1>
          <p className="lead">
            Subes el PDF de tus slides y el audio de la charla. En un paso recibes clips verticales con
            subtítulos, un carrusel y un mini-sitio, con los colores de tus propias slides.
          </p>
          <ul className="diffs">
            <li>
              <strong>Slide-sync:</strong> cada bullet aparece en la palabra exacta en que lo dices.
            </li>
            <li>
              <strong>Sin video:</strong> funciona solo con slides y audio.
            </li>
            <li>
              <strong>Tu marca:</strong> colores sacados de tu PDF, aunque las slides sean imágenes.
            </li>
          </ul>
          <p className="note">
            Demo sin login con una charla real: <em>{talk.title}</em>, de {talk.speaker} en el {talk.event}.
            Dale play: la slide cambia cuando ellos la cambian y cada palabra se resalta cuando la dicen.
          </p>
        </div>
        <ClipVideo talk={talk} clipId={talk.clips[0].id} />
      </section>

      <section>
        <h2>Más clips de esta charla</h2>
        <p className="note">MP4 verticales 9:16 renderizados con los mismos datos: listos para Reels, TikTok o Shorts.</p>
        <div className="grid3">
          {talk.clips.slice(1).map((c) => (
            <div key={c.id} className="card">
              <ClipVideo talk={talk} clipId={c.id} />
              <h3>{c.title}</h3>
            </div>
          ))}
        </div>
        <p>
          <Link href={`/t/${talk.slug}`}>Ver el mini-sitio de esta charla →</Link>
        </p>
      </section>

      {m && (
        <section>
          <h2>De dónde sale cada dato</h2>
          <table>
            <tbody>
              <tr>
                <th>Audio</th>
                <td>{m.source}</td>
              </tr>
              <tr>
                <th>Transcripción</th>
                <td>
                  Amazon Transcribe ({m.transcribe.language}) con tiempo por palabra y un vocabulario armado con
                  las palabras de las slides. {m.transcribe.corrections} correcciones revisadas a mano
                  (&ldquo;Asian Core&rdquo; → AgentCore).
                </td>
              </tr>
              <tr>
                <th>Slide-sync</th>
                <td>
                  <code>{m.slidesync.model}</code> propuso en qué palabra empieza cada bullet en{" "}
                  {(m.slidesync.latencyMs / 1000).toFixed(1).replace(".", ",")} s
                  {usd && <> (≈ {usd} USD)</>}. El código lo validó:{" "}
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
        </section>
      )}

      <section>
        <h2>Cómo funciona</h2>
        <ol className="steps">
          <li><strong>Subida:</strong> PDF y audio (MP3, M4A, WAV) o MP4, directo a S3 con URL prefirmada.</li>
          <li><strong>Transcripción:</strong> Amazon Transcribe marca cada palabra con su tiempo.</li>
          <li><strong>Guion:</strong> Bedrock (Converse API, modelo por tarea) propone momentos y bullets en JSON. El código valida.</li>
          <li><strong>Render:</strong> HyperFrames en Lambda y Step Functions genera los MP4 9:16 y 16:9.</li>
          <li><strong>Publicación:</strong> mini-sitio público en Amplify Hosting.</li>
        </ol>
      </section>
    </>
  );
}
