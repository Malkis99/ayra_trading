"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { Language } from "@/lib/i18n/types";

// Keep the shell and its local-erase dependencies in the initial asset graph.
// Defer module evaluation until rendered: diagnostics must not initialize storage
// or mount the normal providers, but ordinary pages must survive a lost late chunk.
const ApplicationShell = dynamic(() => import(/* webpackMode: "eager" */ "./Shell").then((m) => m.Shell));
export function RouteShell({ children, initialLang }: { children: React.ReactNode; initialLang: Language }) {
  const pathname = usePathname();
  if (pathname === "/diagnostics") return <>{children}</>;
  return <ApplicationShell initialLang={initialLang}>{children}</ApplicationShell>;
}
