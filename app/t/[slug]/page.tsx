import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ClipVideo from "@/components/ClipVideo";
import { getTalk, TALKS, type Talk } from "@/lib/demo";
import { getTalkFromS3 } from "@/lib/talks-server";

type Props = { params: Promise<{ slug: string }> };

// La demo se genera en el build y funciona sin AWS. Cualquier otro slug es una charla del pipeline:
// se lee en el servidor desde talks/<slug>.json en S3 la primera vez que alguien la pide, y se vuelve a leer
// como máximo cada 60 s (el pipeline puede reescribirla, por ejemplo al agregar los MP4).
export const dynamicParams = true;
export const revalidate = 60;

export function generateStaticParams() {
  return TALKS.map((t) => ({ slug: t.slug }));
}

const loadTalk = cache(async (slug: string): Promise<Talk | null> => {
  const demo = getTalk(slug);
  if (demo) return demo;
  return getTalkFromS3(slug);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const talk = await loadTalk((await params).slug);
  return talk
    ? {
        title: `${talk.title} · ${talk.event}`,
        description: `Clips verticales, carrusel y mini-sitio de la charla de ${talk.speaker}. ${talk.clips[0]?.hook ?? ""}`.trim(),
        openGraph: { title: talk.title, description: talk.clips[0]?.hook, type: "article" },
      }
    : {};
}

export default async function MiniSite({ params }: Props) {
  const talk = await loadTalk((await params).slug);
  if (!talk) notFound();
  const { colors, fonts, radius } = talk.brand;

  return (
    <>
    <div className="minisite" style={{ background: colors.bg, color: colors.fg, fontFamily: fonts.body, borderRadius: radius }}>
      <p style={{ color: colors.muted }}>{talk.event}</p>
      <h1 style={{ fontFamily: fonts.heading }}>{talk.title}</h1>
      <p>{talk.speaker}</p>

      <h2 style={{ fontFamily: fonts.heading }}>Clips</h2>
      <div className="grid3">
        {talk.clips.map((c) => (
          <div key={c.id}>
            <ClipVideo talk={talk} clipId={c.id} />
            <p>{c.title}</p>
          </div>
        ))}
      </div>

      <h2 style={{ fontFamily: fonts.heading }}>Carrusel</h2>
      <div className="carousel">
        {talk.carousel.map((text, i) => (
          <div key={i} className="carousel-card" style={{ borderColor: colors.accent, borderRadius: radius - 4 }}>
            <span style={{ color: colors.accent }}>{i + 1}/{talk.carousel.length}</span>
            <p style={{ fontFamily: fonts.heading }}>{text}</p>
          </div>
        ))}
      </div>

      <h2 style={{ fontFamily: fonts.heading }}>Marca extraída de las slides</h2>
      <div className="swatches">
        {Object.entries(colors).map(([k, v]) => (
          <div key={k}>
            <span style={{ background: v, borderColor: colors.muted }} />
            <code>{k} {v}</code>
          </div>
        ))}
      </div>
    </div>
    <p className="note">
      Mini-sitio hecho con Eco-clip. ¿Diste una charla? <Link href="/probar">Prueba con tus slides →</Link>
    </p>
    </>
  );
}
