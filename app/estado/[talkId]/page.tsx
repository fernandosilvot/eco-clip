import type { Metadata } from "next";
import { notFound } from "next/navigation";
import JobStatus from "@/components/JobStatus";
import { TALK_ID } from "@/lib/manifest";

type Props = { params: Promise<{ talkId: string }> };

export const metadata: Metadata = { title: "Estado de la charla · Eco-clip", robots: { index: false, follow: false } };

export default async function Estado({ params }: Props) {
  const { talkId } = await params;
  if (!TALK_ID.test(talkId)) notFound();
  return (
    <section className="narrow">
      <p className="eyebrow">Procesamiento</p>
      <h1>Estado de la charla</h1>
      <p className="note">
        Identificador: <code>{talkId}</code>. Guarda esta página: se actualiza sola cada 5 segundos.
      </p>
      <JobStatus talkId={talkId} />
    </section>
  );
}
