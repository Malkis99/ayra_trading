"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { partOf, pathOf, PLACE_IDS, tourOf } from "@/lib/companion/places";
import { ChipButton, Pick, type PageProps } from "./parts";
import { PlaceRow } from "./ToolPages";

/** «Where is what»: every place the companion can walk to, one section of the site at a time, the current one first. */
export function GuidePage({ w, show, tour }: PageProps & { tour: () => void }) {
  const here = partOf(usePathname() ?? "");
  const parts = Array.from(new Set(PLACE_IDS.map(pathOf))).sort((a, b) => Number(b === here) - Number(a === here));
  const [picked, setPicked] = useState<string | null>(null), part = picked ?? parts[0];
  return (
    <div className="space-y-2" data-testid="companion-guide">
      <p className="px-1 text-mu">{w.guide.lead}</p>
      {here && <ChipButton strong onClick={tour} data-testid="companion-tour">{w.guide.here}</ChipButton>}
      <div role="group" aria-label={w.guide.sections} className="flex flex-wrap gap-1.5">{parts.map((x) => <Pick key={x} on={x === part} onClick={() => setPicked(x)} data-part={x}>{w.guide.parts[x]}</Pick>)}</div>
      <ul aria-label={w.guide.parts[part]} className="space-y-1">{tourOf(part).map((id) => <li key={id}><PlaceRow id={id} w={w} show={show} /></li>)}</ul>
    </div>
  );
}
