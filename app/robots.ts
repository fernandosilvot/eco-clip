import type { MetadataRoute } from "next";

const SITE = process.env.SITE_URL ?? "https://eco-clip.amplify.app";

// Público para buscadores y para el sistema de puntuación con IA del concurso. La carga del equipo no se indexa.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/nueva", "/estado/", "/api/"] }, sitemap: `${SITE}/sitemap.xml` };
}
