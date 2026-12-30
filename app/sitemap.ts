import { MetadataRoute } from "next";

/** Базовый адрес сайта из тех же env-переменных, что и siteUrl() в app/layout.tsx. */
function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return new URL(explicit);
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return new URL(vercel ? `https://${vercel}` : "http://localhost:3000");
}

/** Только публичные разделы сайта. Личные и технические маршруты в карту не входят. */
const publicPages = ["/", "/academy", "/help", "/legal/privacy", "/legal/terms"];

export default function Sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return publicPages.map((path) => ({
    url: `${base.origin}${path}`,
    lastModified: new Date(),
    changeFrequency: "weekly",
    priority: path === "/" ? 1 : 0.5,
  }));
}
