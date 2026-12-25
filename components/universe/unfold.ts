/** Marks the root of the app's pages: the site that opens behind the portal (components/Shell.tsx). */
export const APP_ROOT_ATTRIBUTE = "data-app-root";
export const findAppRoot = () => document.querySelector<HTMLElement>(`[${APP_ROOT_ATTRIBUTE}]`);

const EASE = "cubic-bezier(.16,.84,.3,1)";
const CARDS = 9;

/**
 * The site unfolds behind the opening portal: the page comes from the depth, the menus slide to their edges and the cards
 * rise one after another. Only plays animations, leaves no styles behind.
 */
export function unfoldApp(root: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof root.animate !== "function") return;
  const play = (el: Element | null, from: Keyframe, duration: number, delay = 0) =>
    el?.animate([from, { transform: "none", opacity: 1 }], { duration, delay, easing: EASE, fill: "backwards" });

  play(root, { transform: "scale(.42)", opacity: 1 }, 1700);
  play(root.querySelector("aside"), { transform: "translateX(-100%)", opacity: 0.2 }, 1300, 250);
  play(root.querySelector("header"), { transform: "translateY(-100%)", opacity: 0.2 }, 1200, 350);
  const bottomNav = Array.from(root.children).find((el) => el.tagName === "NAV");
  play(bottomNav ?? null, { transform: "translateY(100%)", opacity: 0.2 }, 1200, 450);

  const page = root.querySelector("main > :first-child");
  const sections = page && page.children.length > 0 ? Array.from(page.children) : [];
  // a grid is not a card: its own children are
  const cards = sections.flatMap((el) => (getComputedStyle(el).display === "grid" ? Array.from(el.children) : [el])).slice(0, CARDS);
  cards.forEach((card, i) => play(card, { transform: "perspective(900px) translateY(90px) rotateX(-38deg) scale(.92)", opacity: 0.1 }, 1100, 150 + i * 90));
}
