import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";

/** Light, safe for the client: how many exercises a topic has (0 = none) and where its practice lives. */
export const practiceCount = (topicId: string): number => PRACTICE_CATALOG.find((c) => c.topic === topicId)?.tasks ?? 0;
export const practiceHref = (topicHref: string) => `${topicHref}/practice`;
