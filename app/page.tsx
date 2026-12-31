"use client";

import React from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { PublicHome } from "@/components/home/PublicHome";
import { HomeDashboard } from "@/components/home/HomeDashboard";

export default function HomePage() {
  const { isPublicVisitor } = useAuth();
  return isPublicVisitor ? <PublicHome /> : <HomeDashboard />;
}
