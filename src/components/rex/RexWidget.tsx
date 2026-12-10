"use client";

/**
 * RexWidget — the launcher for Rex, RecruitKr's recruitment chat assistant.
 * Renders nothing unless the visitor may see Rex (public page, signed out, not
 * in Site Studio's preview) and the backend says Rex is on (`/chat/status`).
 */

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getSession } from "@/lib/auth";
import { fetchRexStatus, REX_TEASER_KEY, REX_USED_KEY, shouldShowRex } from "@/lib/rex";
import RexPanel from "./RexPanel";

const TEASER_DELAY_MS = 8000;

// Below `lg` the MobileBottomNav (h-16 + safe area) is on screen; clear it.
const ABOVE_NAV = "bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6";

export default function RexWidget() {
  const pathname = usePathname() || "/";
  const [allowed, setAllowed] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [teaser, setTeaser] = useState(false);

  useEffect(() => {
    setAllowed(
      shouldShowRex({
        pathname,
        signedIn: !!getSession(),
        studio: new URLSearchParams(window.location.search).has("studio"),
      }),
    );
  }, [pathname]);

  useEffect(() => {
    if (!allowed || enabled) return;
    let cancelled = false;
    fetchRexStatus()
      .then((on) => !cancelled && setEnabled(on))
      .catch(() => undefined); // status down = Rex stays hidden.
    return () => {
      cancelled = true;
    };
  }, [allowed, enabled]);

  const visible = allowed && enabled;

  useEffect(() => {
    if (!visible) return;
    try {
      if (localStorage.getItem(REX_TEASER_KEY)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      setTeaser(true);
      try {
        localStorage.setItem(REX_TEASER_KEY, "1");
      } catch {
        /* ignore */
      }
    }, TEASER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  const openPanel = () => {
    try {
      localStorage.setItem(REX_USED_KEY, "1");
    } catch {
      /* ignore */
    }
    setTeaser(false);
    setOpen(true);
  };

  if (open) return <RexPanel onClose={() => setOpen(false)} />;

  return (
    <div className={`fixed right-4 z-[60] flex items-end gap-2 md:right-6 ${ABOVE_NAV}`}>
      {teaser ? (
        <div className="relative mb-2 rounded-2xl rounded-br-sm border border-border bg-card py-2 pl-3 pr-7 text-sm font-medium text-foreground shadow-lg">
          <button type="button" onClick={openPanel}>
            Job chahiye? Baat karo 👋
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setTeaser(false)}
            className="absolute right-2 top-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            ✕
          </button>
        </div>
      ) : null}
      <button
        type="button"
        aria-label="Chat with Rex"
        onClick={openPanel}
        className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-white bg-[#264a7f] shadow-xl transition hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#69a44f] focus-visible:ring-offset-2"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/rex/rex-avatar-128.webp"
          srcSet="/rex/rex-avatar-128.webp 1x, /rex/rex-avatar-256.webp 2x"
          alt=""
          width={56}
          height={56}
          className="h-full w-full object-cover"
        />
      </button>
    </div>
  );
}
