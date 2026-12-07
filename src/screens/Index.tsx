"use client";

import dynamic from "next/dynamic";
import { Fragment, type ReactNode } from "react";
import Navbar from "@/components/Navbar";
import { useSiteContent } from "@/components/site/SiteContentProvider";
import { HOME_SECTION_IDS } from "../../backend/src/shared/siteContentSchema.js";
import Footer from "@/components/Footer";
import FeaturedJobsSection from "@/components/FeaturedJobsSection";
import type { Job } from "@/lib/jobs";

/**
 * Below-the-fold sections are code-split. Everything on the home page used to
 * ship in one client bundle (~745 KB of JS for the route, per the audit); the
 * hero and the job strip are what a visitor sees first, so only those are in
 * the initial chunk. The rest still server-renders (ssr: true is the default)
 * — this changes how the JS is delivered, not what crawlers get.
 */
const JobShowcase = dynamic(() => import("@/components/JobShowcase"), {
  loading: () => <SectionSkeleton className="h-[520px]" />,
});
const HomeWhyUs = dynamic(() => import("@/components/HomeWhyUs"), {
  loading: () => <SectionSkeleton className="h-[480px]" />,
});
const Placement = dynamic(() => import("@/components/placement"), {
  loading: () => <SectionSkeleton className="h-[360px]" />,
});
const HomeTestimonials = dynamic(() => import("@/components/HomeTestimonials"), {
  loading: () => <SectionSkeleton className="h-[520px]" />,
});
const HomeClosingCta = dynamic(() => import("@/components/HomeClosingCta"), {
  loading: () => <SectionSkeleton className="h-[320px]" />,
});

/** Reserves the section's height so nothing jumps while a chunk loads. */
function SectionSkeleton({ className }: { className: string }) {
  return <div aria-hidden className={`w-full animate-pulse bg-slate-50 ${className}`} />;
}

/**
 * Home page: seven sections, and why these seven.
 *
 * The audit measured the previous page at ~7,700 px across 15+ sections —
 * jobs, categories, process, stats, why-us, testimonials, employers, FAQ,
 * CTA, partners, fresh jobs — and found that the one action that matters
 * (search → read a job → apply) was buried under them. This cut keeps the
 * sections that move a visitor towards a job and drops the ones that
 * duplicate a dedicated page:
 *
 *   1. Hero + search          — the action
 *   2. Fresh on the board     — real jobs, immediately (was the LAST section)
 *   3. Categories             — a second way in, with live counts
 *   4. Why RecruitKr          — three reasons, once the jobs have been seen
 *   5. By the numbers         — track record
 *   6. Success stories        — people, in their own words
 *   7. Closing CTA
 *
 * Removed from the home page (still live elsewhere): the FAQ (→ /faqs), the
 * partner-logo marquee (→ /partners), "companies hiring" (two employers made
 * it look thin; it returns when the board has depth), and written reviews
 * (rendered nothing until reviews exist).
 */
// Site Studio key `home.sections` can reorder or hide what follows the hero.
const SECTIONS: Record<string, (latestJobs?: Job[]) => ReactNode> = {
  "latest-jobs": (latestJobs) => <FeaturedJobsSection variant="latest" initialJobs={latestJobs} />,
  "job-showcase": () => <JobShowcase />,
  "why-us": () => <HomeWhyUs />,
  placement: () => <Placement />,
  testimonials: () => <HomeTestimonials />,
  "closing-cta": () => <HomeClosingCta />,
};
const SECTION_DEFAULTS = { order: HOME_SECTION_IDS.map((id) => ({ id, visible: true })) as { id?: string; visible?: boolean }[] };

/** Published order first; any section it doesn't mention keeps showing, after it, in the default order. */
function sectionOrder(order: { id?: string; visible?: boolean }[]): string[] {
  const seen = new Set<string>();
  const shown: string[] = [];
  for (const { id, visible } of order) {
    if (!id || !SECTIONS[id] || seen.has(id)) continue;
    seen.add(id);
    if (visible !== false) shown.push(id);
  }
  return [...shown, ...HOME_SECTION_IDS.filter((id) => !seen.has(id))];
}

/**
 * `hero` is the server-rendered HeroSection, handed in by app/page.tsx (a
 * Server Component can't be imported into this client screen, only passed in).
 * `latestJobs` is the server-fetched board, so "just posted" is in the HTML.
 */
const Index = ({ hero, latestJobs }: { hero: ReactNode; latestJobs?: Job[] }) => {
  const { order } = useSiteContent("home.sections", SECTION_DEFAULTS);
  return (
    <div className="min-h-screen bg-white">
      <Navbar />
      <main id="main">
        {hero}
        {sectionOrder(order).map((id) => (
          <Fragment key={id}>{SECTIONS[id](latestJobs)}</Fragment>
        ))}
      </main>
      <Footer />
    </div>
  );
};

export default Index;
