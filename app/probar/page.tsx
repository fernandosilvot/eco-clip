import type { Metadata } from "next";
import Link from "next/link";
import TrialStudio from "@/components/TrialStudio";

export const metadata: Metadata = {
  title: "Probar con tus slides, sin clave",
  description:
    "Pega los bullets de tus slides (o elige tu PDF) y mira en tu navegador cómo Eco-clip los convierte en un clip vertical 9:16 con subtítulos. Sin registro, sin clave y sin costo.",
  openGraph: {
    title: "Probar Eco-clip con tus slides",
    description: "Tus slides convertidas en un clip vertical 9:16, en tu navegador y en menos de un minuto.",
    type: "website",
  },
};

export default function Probar() {
  return (
    <section>
      <p className="eyebrow">Sin clave · sin registro · gratis</p>
      <h1>Prueba con tus slides</h1>
      <p className="lead">
        Pega los bullets de tu charla, o elige tu PDF, y mira cómo quedarían en un clip vertical: el título arriba,
        cada bullet entrando a su tiempo, subtítulos y un cierre con tu color.
      </p>

      <TrialStudio />

      <div className="honest">
        <p>
          Esta vista previa corre en tu navegador. La versión completa transcribe tu charla con Amazon Transcribe,
          sincroniza cada bullet con la voz usando Amazon Bedrock y renderiza los clips con HyperFrames en AWS Lambda;
          esa carga usa una clave del equipo porque cada charla tiene costo.
        </p>
        <p>
          <Link href="/t/charla-agentcore" className="cta">
            Ver una charla real procesada de punta a punta →
          </Link>{" "}
          <Link href="/costs">Cuánto cuesta procesar una charla</Link>
        </p>
      </div>
    </section>
  );
}
