import {
  BallotIcon,
  BoxIcon,
  BroomIcon,
  CalculatorIcon,
  CarIcon,
  ChefHatIcon,
  ComputerIcon,
  GraduationCapIcon,
  HeadsetIcon,
  JewelryIcon,
  LawIcon,
  LeafIcon,
  MegaphoneIcon,
  OfficeIcon,
  PaletteIcon,
  RealEstateIcon,
  SecurityCameraIcon,
  ShieldIcon,
  ShirtIcon,
  SofaIcon,
  type IconType,
} from "@/components/icons8";
import type { Job } from "@/lib/jobs";

export type CompanyVisual = { icon: IconType; label?: string };

// First match wins. Some live employers are listed by name because neither their name nor department states the trade.
const INDUSTRIES: [RegExp, IconType, string][] = [
  [/jewel|diamond|\bgems?\b/i, JewelryIcon, "Jewellery"],
  [/education|\bed-?tech\b|school|college|academy|coaching|counsell?[eo]r/i, GraduationCapIcon, "Education"],
  [/apparel|garment|shirt|textile|fashion|clothing|(ethnic|men'?s) wear|about men|pantaloons/i, ShirtIcon, "Fashion & apparel"],
  [/furniture|carpent|\bwood|interior|\bmistri\b/i, SofaIcon, "Furniture & interiors"],
  [/cctv|surveillance|sig senz/i, SecurityCameraIcon, "CCTV & security"],
  [/real e?state|propert(y|ies)|builders?\b/i, RealEstateIcon, "Real estate"],
  [/automobile|automotive|\bcars?\b|spinny/i, CarIcon, "Cars"],
  [/\blegal|\blaw\b|advocate/i, LawIcon, "Legal"],
  [/election/i, BallotIcon, "Elections"],
  [/organic|agri|\bfarm/i, LeafIcon, "Organic products"],
  [/just design|graphic design/i, PaletteIcon, "Design"],
];

// Only for listings whose industry is unknown: these describe the role, so they carry no company label.
const ROLES: [RegExp, IconType][] = [
  [/tell?e-? ?(call|sales)/i, HeadsetIcon],
  [/account/i, CalculatorIcon],
  [/guard/i, ShieldIcon],
  [/housekeep|clean/i, BroomIcon],
  [/chef|cook/i, ChefHatIcon],
  [/computer|data entry/i, ComputerIcon],
  [/loader|helper|packing|delivery/i, BoxIcon],
  [/sales|marketing/i, MegaphoneIcon],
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
  return { icon: hit?.[1] ?? OfficeIcon };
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
