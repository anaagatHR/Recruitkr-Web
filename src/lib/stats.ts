"use client";

import { useEffect, useState } from "react";
import { fetchSiteStats, type SiteStats } from "@/lib/siteStats";

// The pure parts live in siteStats.ts so server components (the homepage) can import them.
export * from "@/lib/siteStats";

export function useSiteStats() {
  const [stats, setStats] = useState<SiteStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchSiteStats()
      .then((result) => {
        if (active) setStats(result);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { stats, loading };
}
