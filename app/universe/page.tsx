"use client";

import React, { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { UniverseLoader } from "@/components/universe/UniverseBackdrop";
import { closeUniverse, openUniverse } from "@/lib/universe-layer";

/** The scene itself is drawn by the shell (components/universe/UniverseLayer.tsx): it stays while the flight changes the page. */
function OpenUniverse() {
  const appear = useSearchParams().get("enter") === "1";
  useEffect(() => {
    openUniverse(appear);
    return closeUniverse;
  }, [appear]);
  return <UniverseLoader />;
}

export default function UniversePage() {
  return (
    <Suspense fallback={<UniverseLoader />}>
      <OpenUniverse />
    </Suspense>
  );
}
