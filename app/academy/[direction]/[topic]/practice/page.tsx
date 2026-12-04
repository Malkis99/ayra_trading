import { notFound } from "next/navigation";
import { PracticeView } from "@/components/academy/PracticeView";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { directionOf, topicById, topicBySlugs } from "@/lib/academy/registry";
import { materialOf } from "@/lib/academy/materials";
import { practiceOf } from "@/lib/academy/practice-sets";

/** One practice page per topic with a practice set (AC-3). Other addresses get the Academy's «no such topic». */
export const generateStaticParams = () => PRACTICE_CATALOG.map(({ topic }) => {
  const t = topicById(topic)!;
  return { direction: directionOf(t.direction).slug, topic: t.slug };
});

export default function AcademyPracticePage({ params }: { params: { direction: string; topic: string } }) {
  const topic = topicBySlugs(params.direction, params.topic);
  const set = topic && practiceOf(topic.id);
  const material = topic && materialOf(topic.id);
  if (!topic || !set || !material) notFound();
  // only this topic's tasks and its section titles go to the browser
  const sections = Object.fromEntries(material.sections.map((s) => [s.id, s.title]));
  return <PracticeView directionSlug={params.direction} topicSlug={params.topic} set={set} sections={sections} />;
}
