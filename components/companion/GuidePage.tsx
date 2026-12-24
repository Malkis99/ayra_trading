"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { partOf, pathOf, PLACE_IDS, tourOf } from "@/lib/companion/places";
import { ChipButton, Head, type PageProps } from "./parts";
import { PlaceRow } from "./ToolPages";

/** «Where is what»: every place the companion can walk to, by sections of the site, the current one first. */
export function GuidePage({ w, show, tour }: PageProps & { tour: () => void }) {
  const here = partOf(usePathname() ?? "");
  const parts = Array.from(new Set(PLACE_IDS.map(pathOf))).sort((a, b) => Number(b === here) - Number(a === here));
  return (
    <div className="space-y-2" data-testid="companion-guide">
      <p className="px-1 text-mu">{w.guide.lead}</p>
      {here && <ChipButton strong onClick={tour} data-testid="companion-tour">{w.guide.here}</ChipButton>}
      {parts.map((part) => (
        <section key={part} aria-label={w.guide.parts[part]} className="space-y-1">
          <Head>{w.guide.parts[part]}</Head>
          <ul className="space-y-1">{tourOf(part).map((id) => <li key={id}><PlaceRow id={id} w={w} show={show} /></li>)}</ul>
        </section>
      ))}
    </div>
  );
}
