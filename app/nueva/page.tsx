import type { Metadata } from "next";
import UploadForm from "@/components/UploadForm";
import type { Brand } from "@/lib/manifest";
import agentcore from "@/data/charla-agentcore.json";

export const metadata: Metadata = {
  title: "Cargar charla (equipo) · Eco-clip",
  robots: { index: false, follow: false },
};

export default function Nueva() {
  return (
    <section className="narrow">
      <p className="eyebrow">Solo para el equipo</p>
      <h1>Cargar una charla</h1>
      <p className="lead">
        Sube el video o audio, las slides y los datos de quienes presentan. Los archivos van directo a S3 y, al
        terminar, el pipeline transcribe, sincroniza cada bullet con la voz y arma los clips.
      </p>
      <p className="note">
        Hace falta la clave del equipo. La demo pública no depende de esta pantalla.
      </p>
      <UploadForm baseBrand={agentcore.brand as Brand} />
    </section>
  );
}
