import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Robots from "./robots";

const ALLOWED = ["/", "/academy", "/help", "/legal/privacy", "/legal/terms"];
const DISALLOWED = [
  "/api/",
  "/auth/",
  "/journal",
  "/profile",
  "/profile-select",
  "/settings",
  "/notifications",
  "/logout",
];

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

describe("app/robots.ts", () => {
  it("разрешает только публичные разделы и запрещает личные и технические маршруты", () => {
    const robots = Robots();
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    expect(rules.length).toBe(1);
    const rule = rules[0];
    expect(rule.userAgent).toBe("*");
    expect(rule.allow).toEqual(ALLOWED);
    expect(rule.disallow).toEqual(DISALLOWED);
  });

  it("указывает абсолютный URL sitemap из базового адреса сайта", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://ayra.example.com";
    const robots = Robots();
    expect(robots.sitemap).toBe("https://ayra.example.com/sitemap.xml");
  });

  it("использует fallback http://localhost:3000 без переменных окружения", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_URL;
    const robots = Robots();
    expect(robots.sitemap).toBe("http://localhost:3000/sitemap.xml");
  });
});
