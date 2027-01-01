"use client";

import React from "react";
import { Logo } from "@/components/brand/Logo";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  BookOpen,
  TrendingUp,
  CheckSquare,
  Users,
  GraduationCap,
  Settings,
  HelpCircle,
  ShieldCheck,
  LogIn,
  LogOut,
} from "lucide-react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useAuth } from "@/lib/auth/auth-context";
import { useAdminAccess } from "@/lib/admin/use-access";
import { useSignOutOnce } from "@/lib/auth/use-sign-out-once";
import { Character } from "@/components/Character";
import { xpForNextLevel } from "@/lib/game";
import { FRAMES, TITLES } from "@/lib/items";
import { ReturnToUniverse, UniverseIcon } from "@/components/universe/ReturnToUniverse";

export function Sidebar() {
  const pathname = usePathname();
  const { dict } = useApp();
  const { gameState } = useGame();
  const { isGuest, isPublicVisitor } = useAuth();
  const admin = useAdminAccess();
  // SETTINGS 2.0: «Sign out» is the last item of the sidebar (signed-in accounts only)
  const signOut = useSignOutOnce();
  const footerLink = (active: boolean) =>
    `flex items-center gap-2 rounded-lg px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${
      active ? "bg-s2 text-tx" : "hover:bg-s2 hover:text-tx"
    }`;

  const navItems = [
    { href: "/", label: dict.nav.home, icon: Home },
    { href: "/journal", label: dict.nav.journal, icon: BookOpen },
    { href: "/market", label: dict.nav.market, icon: TrendingUp },
    { href: "/quests", label: dict.nav.quests, icon: CheckSquare },
    { href: "/community", label: dict.nav.community, icon: Users },
    { href: "/academy", label: dict.nav.academy, icon: GraduationCap },
  ];

  const frameColor = FRAMES[gameState.frame]?.color || "#a38ad1";
  const titleName =
    gameState.title === 1
      ? dict.titles.titleNovice
      : gameState.title === 2
      ? dict.titles.titleDisciplined
      : gameState.title === 3
      ? dict.titles.titleStrategist
      : "";

  const nextLevelXp = xpForNextLevel(gameState.level);
  const xpPercent = Math.min(
    100,
    Math.round((gameState.xp / nextLevelXp) * 100)
  );

  return (
    <aside className="hidden h-full w-[220px] flex-col overflow-y-auto border-r border-line bg-gradient-to-b from-[#17161e] to-[#121117] p-3 [scrollbar-width:none] md:flex [&::-webkit-scrollbar]:hidden">
      {/* Logo */}
      <Link href="/" aria-label={dict.brand.home} className="mb-3 flex h-14 items-center rounded-lg px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
        <Logo variant="lockup" height={38} priority decorative />
      </Link>

      {/* Navigation Links */}
      <nav className="flex flex-col gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${
                isActive
                  ? "bg-gradient-to-r from-pri/25 to-transparent text-tx"
                  : "text-mu hover:bg-s2 hover:text-tx"
              }`}
            >
              <div
                className={`grid h-7 w-7 place-items-center rounded-lg ${
                  isActive ? "bg-pri text-white" : "bg-white/5 text-mu"
                }`}
              >
                <Icon size={16} aria-hidden="true" />
              </div>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* The way back to the 3D Universe: apart from the sections of the site */}
      <div className="mt-2 border-t border-line pt-2">
        <ReturnToUniverse className="group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-tx transition-colors hover:bg-pri/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-pri to-[#2a1766] text-white shadow-[0_0_14px_rgba(110,71,214,.45)] transition-shadow group-hover:shadow-[0_0_20px_rgba(163,138,230,.7)]">
            <UniverseIcon size={17} />
          </span>
          <span>{dict.universe.back}</span>
        </ReturnToUniverse>
      </div>

      <div className="min-h-3 flex-1" />

      {/* Footer Area with Profile Card, Settings, Help, Sign out */}
      <div className="flex shrink-0 flex-col gap-1.5">
        {/* Profile Card (public visitors see a sign-in entry instead of personal data) */}
        {isPublicVisitor ? (
          <Link
            href="/login"
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-vi/40 bg-pri/20 p-2.5 text-xs font-semibold text-tx transition-colors hover:border-vi"
          >
            <LogIn size={15} aria-hidden="true" />
            <span>{dict.publicHome.signInBtn}</span>
          </Link>
        ) : (
        <Link
          href="/profile"
          className={`flex items-center gap-2.5 rounded-xl border border-line bg-gradient-to-b from-[#211f2b] to-[#1a1922] p-2.5 transition-colors hover:border-vi ${
            pathname === "/profile" ? "border-vi" : ""
          }`}
        >
          {/* Avatar Container */}
          <div
            className="relative grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full border-2 bg-[#241d3a]"
            style={{ borderColor: frameColor }}
          >
            <Character appearance={gameState.profile.appearance} equipment={gameState.equipment} size="avatar" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 w-full">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs font-semibold text-tx">
                {gameState.name}
              </span>
              {isGuest && (
                <span
                  className="flex-none rounded bg-vi/20 px-1.5 py-0.5 text-[9px] font-bold text-vi leading-none shrink-0"
                  aria-label={dict.account.guestBadgeLabel}
                >
                  {dict.account.guestBadgeLabel}
                </span>
              )}
            </div>
            <span className="text-[11px] text-mu truncate">
              {dict.topbar.level} {gameState.level}
              {titleName ? ` · ${titleName}` : ` · ${dict.titles.titleNovice}`}
            </span>
            <div className="xp h-1 w-full bg-white/10">
              <i
                className="block h-full bg-vi"
                style={{ width: `${xpPercent}%` }}
              />
            </div>
            <span className="text-[10px] text-mu">{dict.topbar.reputation}</span>
          </div>
        </Link>
        )}

        {/* Settings & Help */}
        <div className="flex flex-col gap-0.5 text-xs text-mu">
          {admin.allowed && <Link href="/admin" aria-current={pathname.startsWith("/admin") ? "page" : undefined} className={footerLink(pathname.startsWith("/admin"))}><ShieldCheck size={15} aria-hidden="true" /><span>{dict.admin.title}</span></Link>}
          <Link
            href="/settings"
            aria-current={pathname.startsWith("/settings") ? "page" : undefined}
            className={footerLink(pathname.startsWith("/settings"))}
          >
            <Settings size={15} aria-hidden="true" />
            <span>{dict.nav.settings}</span>
          </Link>
          <Link
            href="/help"
            aria-current={pathname.startsWith("/help") ? "page" : undefined}
            className={footerLink(pathname.startsWith("/help"))}
          >
            <HelpCircle size={15} aria-hidden="true" />
            <span>{dict.nav.help}</span>
          </Link>
        </div>

        {/* Sign out: last, apart from navigation */}
        {signOut.shown && (
          <div className="mt-1 border-t border-line pt-1.5 text-xs text-mu">
            <button
              type="button"
              onClick={signOut.run}
              disabled={signOut.busy}
              aria-busy={signOut.busy}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi disabled:cursor-wait disabled:opacity-60"
              data-testid="sidebar-sign-out"
            >
              <LogOut size={15} aria-hidden="true" />
              <span>{dict.account.signOutBtn}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
