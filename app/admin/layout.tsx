import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { readAdminIdentity } from "@/lib/admin/identity";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const access = await readAdminIdentity();
  if (access.ok) return children;
  const dict = cookies().get("NEXT_LOCALE")?.value === "en" ? en : ru;
  return <section className="card mx-auto max-w-xl"><h1 className="text-lg font-semibold">{dict.universeAdmin.title}</h1><p className="text-sm text-mu">{dict.universeAdmin.forbidden}</p></section>;
}
