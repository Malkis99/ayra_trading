import type { Localized } from "../types";

/** One text in both languages, same meaning: l("русский", "English"). */
export const l = (ru: string, en: string): Localized => ({ ru, en });
