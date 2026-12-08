import type { Metadata } from "next";
import { buildMetadata } from "@/lib/seo";
import Index from "@/screens/Index";
import HeroSection, { HERO_PHOTOS } from "@/components/HeroSection";
import { fetchJobs, isOpen } from "@/lib/jobs";
import { fetchSiteStats } from "@/lib/siteStats";

/**
 * The marketing home page, served at `/` itself. It briefly lived at /home
 * behind a `/` → /home redirect, which split the homepage across two URLs in
 * Google; /home now 301s here (next.config.mjs).
 */

// ISR: the hero's counts and the "just posted" strip are real data baked into the HTML, refreshed every 5 minutes.
export const revalidate = 300;

const OG_IMAGE = "/images/hero/recruitkr-og-1200x630.jpg";

const base = buildMetadata({
  // Bare: used for the social title ("... | RecruitKr"); the <title> is set below.
  title: "Recruitment Agency in Jaipur | Verified Jobs",
  description:
    "RecruitKr is a recruitment agency in Jaipur connecting job seekers with verified jobs across India, free to apply, and helping employers hire faster.",
  path: "/",
  image: OG_IMAGE,
  keywords: [
    "recruitment agency Jaipur",
    "recruitment agency India",
    "jobs in Jaipur",
    "non tech jobs in Jaipur",
    "recruiting in Jaipur",
    "verified jobs",
    "hiring partner",
    "placement services",
  ],
});

export const metadata: Metadata = {
  ...base,
  // The layout's "%s | RecruitKr" template only applies to child segments, not
  // to the page beside it, so the homepage spells its full title out.
  title: { absolute: "Recruitment Agency in Jaipur | Verified Jobs – RecruitKr" },
  // Absolute with the trailing slash: a relative "/" resolves to the bare origin.
  alternates: { canonical: "https://www.recruitkr.com/" },
  openGraph: {
    ...base.openGraph,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: HERO_PHOTOS.team.alt }],
  },
};

export default async function Page() {
  const [stats, board] = await Promise.all([
    fetchSiteStats(),
    fetchJobs().catch(() => ({ jobs: [], live: false })),
  ]);
  // Seed fallback jobs are fictional: never count or list them as real openings.
  const jobs = board.live ? board.jobs : [];
  return <Index hero={<HeroSection stats={stats} jobs={jobs.filter(isOpen)} />} latestJobs={board.live ? jobs : undefined} />;
}
