import type { MetadataRoute } from "next";

const SITE = process.env.SITE_URL ?? "https://eco-clip.amplify.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/probar", "/t/charla-agentcore", "/costs"].map((p) => ({ url: `${SITE}${p}`, changeFrequency: "weekly" }));
}
