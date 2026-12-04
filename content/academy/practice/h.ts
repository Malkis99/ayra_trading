import type { TaskChoice } from "../types";
import { l } from "../materials/l";

export { l };

/** One answer choice: its text and why it is right or wrong, RU and EN. */
export const ch = (id: string, ru: string, en: string, whyRu: string, whyEn: string): TaskChoice =>
  ({ id, text: l(ru, en), feedback: l(whyRu, whyEn) });
