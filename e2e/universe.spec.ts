import { expect, test, type FrameLocator, type Page } from "@playwright/test";
import { submitPasswordSignIn, TEST_PASSWORD } from "./helpers/auth";

/** The 3D scene is replaced with a small page: this suite checks the site's side (access, sign-in, what the scene is told). */
const STUB = `<!doctype html><button id="login">login</button><button id="exit">exit</button><button id="enter">enter</button><button id="done">done</button><button id="shown">shown</button><pre id="got">none</pre><script>
addEventListener("message",e=>{if(e.data&&e.data.ayra==="account")got.textContent=JSON.stringify(e.data);if(e.data&&e.data.ayra==="reveal")got.textContent="reveal"});
login.onclick=()=>parent.postMessage({ayra:"login"},location.origin);for(const b of [enter,done,shown])b.onclick=()=>parent.postMessage({ayra:b.id},location.origin);exit.onclick=()=>parent.postMessage({ayra:"exit"},location.origin);
parent.postMessage({ayra:"ready"},location.origin)</script>`;

const EMAIL = "resident@example.com";

async function open(page: Page, url = "/universe"): Promise<FrameLocator> {
  await page.goto(url);
  return page.frameLocator("iframe[src^='/universe-scene/']");
}

test.describe("Universe", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/universe-scene/index.html*", (r) => r.fulfill({ contentType: "text/html", body: STUB }));
    await page.addInitScript(
      ({ email, password }) => {
        (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
        if (window !== window.top || localStorage.getItem("ayra_mock_accounts_v1")) return;
        const now = "2026-12-01T00:00:00.000Z";
        const id = "mock-resident";
        const profile = { id, nickname: "Resident1", locale: "ru", timezone: "UTC", age_group: "18-24", minor_mode: false, consent_at: now, consent_version: "1.0-draft", created_at: now, updated_at: now };
        localStorage.setItem("ayra_mock_accounts_v1", JSON.stringify({ [email]: { id, email, password, confirmed: true, created_at: now, profile } }));
      },
      { email: EMAIL, password: TEST_PASSWORD }
    );
  });

  test("a visitor sees the scene without signing in and gets no personal data", async ({ page }) => {
    const scene = await open(page);
    await expect(scene.locator("#got")).toContainText('"account":null');
    expect(new URL(page.url()).pathname).toBe("/universe");
    await expect(page.locator("nav")).toHaveCount(0);
    // the scene has sound: the frame may start it after a tap made anywhere on the site
    await expect(page.locator("iframe[src^='/universe-scene/']")).toHaveAttribute("allow", "autoplay");
  });

  test("the scene's sign-in opens the site's own form and brings the character back", async ({ page }) => {
    const scene = await open(page);
    await scene.locator("#login").click();
    await page.waitForURL((u) => u.pathname === "/login" && u.searchParams.get("next") === "/universe?enter=1");
    await submitPasswordSignIn(page, EMAIL);

    // back in the Universe with the account's own character, told to appear at once
    await page.waitForURL((u) => u.pathname === "/universe", { timeout: 15000 });
    const got = page.frameLocator("iframe[src^='/universe-scene/']").locator("#got");
    await expect(got).toContainText('"name":"Resident1"');
    const message = JSON.parse((await got.textContent()) ?? "{}");
    expect(message.account.level).toBeGreaterThanOrEqual(1);
    expect(message.account.stats).toHaveLength(8);
    // the scene never learns who the person is beyond the passport
    expect(JSON.stringify(message)).not.toContain(EMAIL);
    expect(JSON.stringify(message)).not.toContain("mock-resident");
  });

  test("an open card of the scene moves the companion aside until it is closed", async ({ page }) => {
    const scene = await open(page);
    await expect(scene.locator("#got")).toContainText('"account":null');
    const say = (ayra: string) => scene.locator("body").evaluate((_, type) => window.parent.postMessage({ ayra: type }, location.origin), ayra);
    await say("card");
    await expect(page.locator("html")).toHaveAttribute("data-universe-card", "");
    await say("nocard");
    await expect(page.locator("html")).not.toHaveAttribute("data-universe-card", "");
    // leaving with an open card leaves nothing behind
    await say("card");
    await scene.locator("#exit").click();
    await page.waitForURL((u) => u.pathname === "/");
    await expect(page.locator("html")).not.toHaveAttribute("data-universe-card", "");
  });

  test("«exit» returns to Home", async ({ page }) => {
    const scene = await open(page);
    await scene.locator("#exit").click();
    await page.waitForURL((u) => u.pathname === "/");
  });

  test("entering Trading opens Home under the flight, then the scene goes away", async ({ page }) => {
    const scene = await open(page);
    await expect(scene.locator("#got")).toContainText('"account":null');
    await scene.locator("#enter").click();
    await page.waitForURL((u) => u.pathname === "/");
    // the same frame is still there (a new one would not remember it) and learns that the site is painted
    await expect(scene.locator("#got")).toHaveText("reveal");
    await scene.locator("#done").click();
    await expect(page.locator("iframe[src^='/universe-scene/']")).toHaveCount(0);
    await expect(page.locator("[data-app-root]")).toBeVisible();
  });

  test("the sidebar brings back: the site folds into a light that waits for the scene", async ({ page }) => {
    const scene = await open(page);
    await scene.locator("#exit").click();
    await page.waitForURL((u) => u.pathname === "/");
    await page.locator("aside").getByTestId("return-to-universe").click();
    await page.waitForURL("**/universe?back=1");
    await expect(page.locator("iframe[src*='back=1']")).toBeVisible();
    await expect(page.getByTestId("universe-ember")).toHaveCount(1);
    await scene.locator("#shown").dispatchEvent("click");
    await expect(page.getByTestId("universe-ember")).toHaveCount(0);
  });
});
