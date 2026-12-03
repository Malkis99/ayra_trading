import { MATERIALS } from "@/content/academy/materials";
import type { Material } from "@/content/academy/types";

/** Server side only: the topic page passes its one material to the client, the other files stay out of the bundle. */
const byTopic = new Map(MATERIALS.map((m) => [m.topic, m]));
export const materialOf = (topicId: string): Material | undefined => byTopic.get(topicId);
