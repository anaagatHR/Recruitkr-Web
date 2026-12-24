import {
  Building2, Calculator, Car, Cctv, ChefHat, Gem, GraduationCap, Hammer, Headset, Leaf, Megaphone, Monitor,
  Package, Palette, Scale, ShieldCheck, Shirt, Sparkles, Vote, type LucideIcon,
} from "lucide-react";
import type { Job } from "@/lib/jobs";

export type CompanyVisual = { icon: LucideIcon; label?: string };

// First match wins. Some live employers are listed by name because neither their name nor department states the trade.
const INDUSTRIES: [RegExp, LucideIcon, string][] = [
  [/jewel|diamond|\bgems?\b/i, Gem, "Jewellery"],
  [/education|\bed-?tech\b|school|college|academy|coaching|counsell?[eo]r/i, GraduationCap, "Education"],
  [/apparel|garment|shirt|textile|fashion|clothing|(ethnic|men'?s) wear|about men|pantaloons/i, Shirt, "Fashion & apparel"],
  [/furniture|carpent|\bwood|interior|\bmistri\b/i, Hammer, "Furniture & interiors"],
  [/cctv|surveillance|sig senz/i, Cctv, "CCTV & security"],
  [/real e?state|propert(y|ies)|builders?\b/i, Building2, "Real estate"],
  [/automobile|automotive|\bcars?\b|spinny/i, Car, "Cars"],
  [/\blegal|\blaw\b|advocate/i, Scale, "Legal"],
  [/election/i, Vote, "Elections"],
  [/organic|agri|\bfarm/i, Leaf, "Organic products"],
  [/just design|graphic design/i, Palette, "Design"],
];

// Only for listings whose industry is unknown: these describe the role, so they carry no company label.
const ROLES: [RegExp, LucideIcon][] = [
  [/tell?e-? ?(call|sales)/i, Headset],
  [/account/i, Calculator],
  [/guard/i, ShieldCheck],
  [/housekeep|clean/i, Sparkles],
  [/chef|cook/i, ChefHat],
  [/computer|data entry/i, Monitor],
  [/loader|helper|packing|delivery/i, Package],
  [/sales|marketing/i, Megaphone],
];

type Signals = Pick<Job, "company" | "sector">;

/** The employer's trade, from its name and department only, so every card and chip of a company agrees. */
export const industryVisual = ({ company, sector }: Signals): CompanyVisual | undefined => {
  const hit = INDUSTRIES.find(([pattern]) => pattern.test(`${company} ${sector}`));
  return hit && { icon: hit[1], label: hit[2] };
};

export const jobVisual = (job: Signals & Pick<Job, "title">): CompanyVisual => {
  const industry = industryVisual(job);
  if (industry) return industry;
  const hit = [...INDUSTRIES, ...ROLES].find(([pattern]) => pattern.test(job.title));
  return { icon: hit?.[1] ?? Building2 };
};

/**
 * Card colour by position in its list, so neighbours always differ (a hash of
 * the job id could not promise that). Each one carries white text at 4.5:1.
 */
export const CARD_ACCENTS = [
  "[&:nth-child(6n+1)]:[--job-accent:#264a7f]",
  "[&:nth-child(6n+2)]:[--job-accent:#c2410c]",
  "[&:nth-child(6n+3)]:[--job-accent:#0f766e]",
  "[&:nth-child(6n+4)]:[--job-accent:#6d28d9]",
  "[&:nth-child(6n+5)]:[--job-accent:#be123c]",
  "[&:nth-child(6n+6)]:[--job-accent:#15803d]",
];
