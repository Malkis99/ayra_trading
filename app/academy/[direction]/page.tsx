import { notFound } from "next/navigation";
import { DirectionView } from "@/components/academy/DirectionView";
import { directionBySlugParam, directions } from "@/lib/academy/registry";

/**
 * One page per direction of the official knowledge base, built at deploy. Any other address reaches the page and gets the Academy's own
 * «no such topic» (not-found.tsx); a static-only route would show the bare framework page instead.
 */
export const generateStaticParams = () => directions.map((d) => ({ direction: d.slug }));

export default function AcademyDirectionPage({ params }: { params: { direction: string } }) {
  if (!directionBySlugParam(params.direction)) notFound();
  return <DirectionView slug={params.direction} />;
}
