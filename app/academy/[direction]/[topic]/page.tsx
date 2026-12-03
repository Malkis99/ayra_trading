import { notFound } from "next/navigation";
import { TopicView } from "@/components/academy/TopicView";
import { directionOf, topicBySlugs, topics } from "@/lib/academy/registry";
import { materialOf } from "@/lib/academy/materials";

/**
 * One page per topic of the map, built at deploy. Any other address reaches the page and gets the Academy's own
 * «no such topic» (not-found.tsx); a static-only route would show the bare framework page instead.
 */
export const generateStaticParams = () => topics.map((t) => ({ direction: directionOf(t.direction).slug, topic: t.slug }));

export default function AcademyTopicPage({ params }: { params: { direction: string; topic: string } }) {
  const topic = topicBySlugs(params.direction, params.topic);
  if (!topic) notFound();
  // only this topic's material goes to the browser
  return <TopicView directionSlug={params.direction} topicSlug={params.topic} material={materialOf(topic.id)} />;
}
