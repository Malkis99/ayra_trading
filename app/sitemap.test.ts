import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Sitemap from "./sitemap";

const PUBLIC_PAGES = ["/", "/academy", "/help", "/legal/privacy", "/legal/terms"];

let originalSiteUrl: string | undefined;

beforeEach(() => {
  originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
});

afterEach(() => {
  if (originalSiteUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  } else {
    process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
  }
});

describe("app/sitemap.ts", () => {
  it("содержит только публичные страницы с абсолютными URL", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://ayra.example.com";
    const sitemap = Sitemap();
    expect(Array.isArray(sitemap)).toBe(true);
    expect(sitemap.length).toBe(PUBLIC_PAGES.length);
    const urls = sitemap.map((entry) => entry.url);
    expect(urls).toEqual(
      PUBLIC_PAGES.map((path) => `https://ayra.example.com${path}`)
    );
    urls.forEach((url) => {
      expect(new URL(url).origin).toBe("https://ayra.example.com");
    });
  });

  it("каждая страница имеет lastModified, changeFrequency и priority", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://ayra.example.com";
    const sitemap = Sitemap();
    sitemap.forEach((entry) => {
      expect(entry.lastModified).toBeInstanceOf(Date);
      const lm = entry.lastModified as Date;
      expect(!isNaN(lm.getTime())).toBe(true);
      expect(entry.changeFrequency).toBe("weekly");
      expect(typeof entry.priority).toBe("number");
    });
    expect(sitemap[0].priority).toBe(1); // главная страница — высший приоритет
    sitemap.slice(1).forEach((entry) => {
      expect(entry.priority).toBe(0.5);
    });
  });

  it("использует fallback http://localhost:3000 без переменных окружения", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_URL;
    const sitemap = Sitemap();
    expect(sitemap[0].url).toBe("http://localhost:3000/");
  });
});
