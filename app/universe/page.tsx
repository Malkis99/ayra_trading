"use client";

import React, { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { UniverseLoader } from "@/components/universe/UniverseBackdrop";
import { closeUniverse, openUniverse, readUniverseWorld } from "@/lib/universe-layer";

/** The scene itself is drawn by the shell (components/universe/UniverseLayer.tsx): it stays while the flight changes the page. */
function OpenUniverse() {
  const params = useSearchParams();
  const appear = params.get("enter") === "1";
  const from = readUniverseWorld(params.get("from"));
  useEffect(() => {
    openUniverse(appear, from);
    return closeUniverse;
  }, [appear, from]);
  return <UniverseLoader />;
}

export default function UniversePage() {
  return (
    <Suspense fallback={<UniverseLoader />}>
      <OpenUniverse />
    </Suspense>
  );
}
