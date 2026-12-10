"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { Language } from "@/lib/i18n/types";

// Do not even import the normal providers on the diagnostic route: their storage
// singletons and mount effects can initialize data or start a cloud exchange.
const ApplicationShell = dynamic(() => import("./Shell").then((m) => m.Shell));
export function RouteShell({ children, initialLang }: { children: React.ReactNode; initialLang: Language }) {
  const pathname = usePathname();
  if (pathname === "/diagnostics") return <>{children}</>;
  return <ApplicationShell initialLang={initialLang}>{children}</ApplicationShell>;
}
