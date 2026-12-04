import { PRACTICE_SETS } from "@/content/academy/practice";
import type { PracticeSet } from "@/content/academy/types";

/** Server side only: the practice page passes its one set to the client, the other sets stay out of the bundle. */
const byTopic = new Map(PRACTICE_SETS.map((s) => [s.topic, s]));
export const practiceOf = (topicId: string): PracticeSet | undefined => byTopic.get(topicId);
