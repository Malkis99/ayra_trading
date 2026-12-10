import { cookies } from "next/headers";
import { DiagnosticsPanel } from "@/components/diagnostics/DiagnosticsPanel";
import packageInfo from "@/package.json";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
export default function DiagnosticsPage() {
  const lang = cookies().get("NEXT_LOCALE")?.value === "en" ? "en" : "ru";
  const candidate = process.env.NEXT_PUBLIC_AYRA_BUILD_SHA;
  const build = candidate && /^[0-9a-f]{40}$/i.test(candidate) ? candidate : null;
  return <DiagnosticsPanel initialLang={lang} version={packageInfo.version} build={build} />;
}
