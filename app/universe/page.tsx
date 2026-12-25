"use client";

import React, { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { UniverseLoader } from "@/components/universe/UniverseBackdrop";
import { closeUniverse, openUniverse } from "@/lib/universe-layer";

/** The scene itself is drawn by the shell (components/universe/UniverseLayer.tsx): it stays while the flight changes the page. */
function OpenUniverse() {
  const params = useSearchParams();
  const appear = params.get("enter") === "1";
  const back = params.get("back") === "1";
  useEffect(() => {
    openUniverse(appear, back);
    return closeUniverse;
  }, [appear, back]);
  return <UniverseLoader />;
}

export default function UniversePage() {
  return (
    <Suspense fallback={<UniverseLoader />}>
      <OpenUniverse />
    </Suspense>
  );
}
