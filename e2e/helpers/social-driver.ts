import { buildSync } from "esbuild";
import type { Page } from "@playwright/test";

let code: string;
/** Bundle actual repository code with the existing test toolchain, only into an intercepted test URL. No app endpoint. */
export async function installSocialDriver(page: Page) {
  code ??= buildSync({ stdin: { contents: `
    import {LocalSocialRepository} from './lib/social/repository';
    const repo = new LocalSocialRepository();
    window.__socialDriver = {follow:(from,to)=>repo.follow(from,to),like:(from,to)=>repo.likeProfile(from,to)};
  `, resolveDir: process.cwd(), loader: "ts" }, bundle: true, platform: "browser", format: "iife", write: false,
    define: { "process.env.NODE_ENV": '"test"' } }).outputFiles[0].text;
  await page.route("**/__social-test-driver.js", route => route.fulfill({ contentType: "application/javascript", body: code }));
  await page.addScriptTag({ url: "/__social-test-driver.js" });
}
