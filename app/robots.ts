import { MetadataRoute } from "next";

/** Базовый адрес сайта из тех же env-переменных, что и siteUrl() в app/layout.tsx. */
function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return new URL(explicit);
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return new URL(vercel ? `https://${vercel}` : "http://localhost:3000");
}

/** Личные и технические маршруты, которые не должны попадать в поисковую выдачу. */
const disallowed = [
  "/api/",
  "/auth/",
  "/journal",
  "/profile",
  "/profile-select",
  "/settings",
  "/notifications",
  "/logout",
];

export default function Robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/academy", "/help", "/legal/privacy", "/legal/terms"],
        disallow: disallowed,
      },
    ],
    sitemap: `${base.origin}/sitemap.xml`,
  };
}
