/**
 * The way back to the Universe: the site folds into a small light, the light waits while the scene loads and becomes the
 * soul of the AYRA stone. The element lives in <body>, so it outlives the change of page.
 */
const FOLD_MS = 680;
const NO_PAGE_MS = 6000;
const NO_SCENE_MS = 15000;
const DARK = "#05030B";

let ember: HTMLElement | null = null;

/** Where the heart of the stone is on the screen, in percent of the height (the first view of the scene: app.js, pose("core")). */
export function heartTop(width: number, height: number) {
  const aspect = width / height;
  const halfView = Math.max(4, (aspect < 0.8 ? 3.15 : 2.45) / aspect);
  return 50 - (0.42 / halfView) * 50;
}

/** Folds the site and calls `then` when the screen is dark except for the light. False: nothing to play, go at once. */
export function foldIntoEmber(root: HTMLElement | null, then: () => void) {
  if (!root || typeof root.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  dropEmber();
  const top = heartTop(window.innerWidth, window.innerHeight);
  const screen = document.createElement("div");
  screen.setAttribute("aria-hidden", "true");
  screen.dataset.testid = "universe-ember";
  // under the site while it folds, over everything while the scene loads
  screen.style.cssText = `position:fixed;inset:0;z-index:-1;pointer-events:none;background:${DARK}`;
  const light = document.createElement("i");
  light.style.cssText = `position:absolute;left:50%;top:${top}%;width:10px;height:10px;margin:-5px;border-radius:50%;background:#fff;box-shadow:0 0 14px 4px #d9ccff,0 0 46px 14px rgba(124,84,240,.75)`;
  screen.append(light);
  document.body.append(screen);
  ember = screen;

  light.animate([{ opacity: 0, transform: "scale(.2)" }, { opacity: 1, transform: "scale(1)" }], { duration: FOLD_MS, easing: "ease-in", fill: "backwards" });
  light.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)" }], { duration: 700, delay: FOLD_MS, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
  root.style.transformOrigin = `50% ${top}%`;
  const fold = root.animate(
    [
      { transform: "none", opacity: 1, borderRadius: "0px", filter: "brightness(1)" },
      { opacity: 1, offset: 0.7 },
      { transform: "scale(.004)", opacity: 0, borderRadius: "60px", filter: "brightness(2.4)" },
    ],
    { duration: FOLD_MS, easing: "cubic-bezier(.6,.02,.9,.5)", fill: "forwards" }
  );
  window.setTimeout(() => {
    screen.style.zIndex = "95";
    then();
  }, FOLD_MS);
  // no connection: the page did not change, the site comes back by itself
  window.setTimeout(() => {
    if (ember !== screen || !root.isConnected) return;
    fold.cancel();
    root.style.transformOrigin = "";
    dropEmber();
  }, NO_PAGE_MS);
  window.setTimeout(() => ember === screen && dropEmber(), NO_SCENE_MS);
  return true;
}

/** The scene is on screen: its stone takes over the light. */
export function handOverEmber() {
  const screen = ember;
  if (!screen) return;
  ember = null;
  screen.style.background = "transparent";
  screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" });
  window.setTimeout(() => screen.remove(), 900);
}

/** The person went somewhere else. */
export function dropEmber() {
  ember?.remove();
  ember = null;
}
