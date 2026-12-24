"use client";

import React, { Suspense } from "react";
import { UniverseScene } from "@/components/universe/UniverseScene";
import { UniverseLoader } from "@/components/universe/UniverseBackdrop";

export default function UniversePage() {
  return (
    <Suspense fallback={<UniverseLoader />}>
      <UniverseScene />
    </Suspense>
  );
}
