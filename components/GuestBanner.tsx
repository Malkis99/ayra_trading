"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { useApp } from "@/lib/context";
import { AppStorage } from "@/lib/storage";
import { Button, Card, buttonClasses } from "@/components/ui";
import { X, LogIn } from "lucide-react";

export function GuestBanner() {
  const { isGuest } = useAuth();
  const { dict } = useApp();
  const { guestBanner } = dict;
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      const isDismissed = AppStorage.getItem("ayra_guest_banner_dismissed") === "true";
      setDismissed(isDismissed);
    } catch {
      setDismissed(false);
    }
  }, []);

  if (!isGuest || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      AppStorage.setItem("ayra_guest_banner_dismissed", "true");
    } catch {
      // ignore
    }
  };

  return (
    <Card className="mb-4 flex flex-wrap items-center justify-between gap-2" data-testid="guest-banner">
      <p className="min-w-0 text-sm text-mu">{guestBanner.text}</p>
      <div className="flex flex-wrap items-center gap-1">
        <Link href="/login" className={buttonClasses("primary", "sm")}>
          <LogIn size={16} aria-hidden="true" />
          {guestBanner.actionBtn}
        </Link>
        <Button size="sm" variant="ghost" className="min-w-[44px]" onClick={handleDismiss}
          title={guestBanner.dismissBtn} aria-label={guestBanner.dismissBtn}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}
