/**
 * The worlds of the AYRA Universe the companion knows (docs/companion-08.md). A world that already works lists its
 * categories of the person's data; a new one joins by adding its categories here and a block in MinePage.tsx.
 * The names and the readiness are the ones of the Universe scene (public/universe-scene/data.js).
 */
export const WORLDS = [
  { id: "trading", name: "Trading", href: "/", categories: ["person", "quests", "journal", "market"] },
  { id: "academy", name: "Academy", href: "/academy", categories: ["academy"] },
  { id: "community", name: "Community", href: null, categories: [] },
  { id: "media", name: "Media", href: null, categories: [] },
] as const satisfies readonly { id: string; name: string; href: string | null; categories: readonly string[] }[];
export type WorldId = (typeof WORLDS)[number]["id"];
export type Category = (typeof WORLDS)[number]["categories"][number];
