import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

const DESCRIPTION =
  "Eco-clip convierte las slides y el audio de una charla en clips verticales 9:16 con subtítulos, un carrusel y un mini-sitio, con cada bullet sincronizado con la voz. Hecho con AWS Amplify Gen 3, Amazon S3, Amazon Transcribe, Amazon Bedrock y HyperFrames en AWS Lambda.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "https://eco-clip.amplify.app"),
  title: {
    default: "Eco-clip · convierte tu charla en clips verticales con subtítulos",
    template: "%s · Eco-clip",
  },
  description: DESCRIPTION,
  applicationName: "Eco-clip",
  keywords: ["charlas", "meetups", "clips verticales", "subtítulos", "AWS Amplify", "Amazon Bedrock", "Amazon Transcribe", "HyperFrames"],
  openGraph: {
    type: "website",
    locale: "es_419",
    siteName: "Eco-clip",
    title: "Eco-clip · tu charla sigue sonando",
    description: DESCRIPTION,
    images: [{ url: "/arquitectura.png", width: 2564, height: 1625, alt: "Arquitectura de Eco-clip en AWS" }],
  },
  twitter: { card: "summary_large_image", title: "Eco-clip · tu charla sigue sonando", description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <header className="site-header">
          <Link href="/" className="logo">
            Eco<span>·</span>clip
          </Link>
          <nav>
            <Link href="/probar">Probar</Link>
            <Link href="/t/charla-agentcore">Charla demo</Link>
            <Link href="/costs">Costos</Link>
            <Link href="/health">Estado</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          Proyecto para el AWS Amplify Competition · #personal-expression · Licencia MIT ·{" "}
          <Link href="/nueva">Carga del equipo</Link>
        </footer>
      </body>
    </html>
  );
}
