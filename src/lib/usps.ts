import { GlobeIcon, HandshakeIcon, HeadsetIcon, HeartIcon, LayersIcon, ReplaceIcon, type IconType } from "@/components/icons8";

const NAVY = "#264a7f";
const GREEN = "#69a44f";
const AMBER = "#e59f56";

/** Claims shown on both the home page and /why-us. `to` is the page that backs each one up. */
export const usps: { icon: IconType; title: string; desc: string; color: string; to: string }[] = [
  {
    icon: HandshakeIcon,
    title: "End-to-End HR Partner",
    desc: "Not just a job board — a complete HR ecosystem from recruitment to retention.",
    color: NAVY,
    to: "/services/hr",
  },
  {
    icon: ReplaceIcon,
    title: "Replacement Guarantee",
    desc: "We stand behind every placement with a confident replacement guarantee.",
    color: GREEN,
    to: "/terms#fees",
  },
  {
    icon: GlobeIcon,
    title: "Multi-Sector Expertise",
    desc: "Deep, specialised knowledge across 12+ industries and growing.",
    color: AMBER,
    to: "/sectors",
  },
  {
    icon: HeadsetIcon,
    title: "Dedicated Account Manager",
    desc: "A single, accountable point of contact for all your hiring needs.",
    color: NAVY,
    to: "/services/recruitment",
  },
  {
    icon: LayersIcon,
    title: "Flexible Staffing Models",
    desc: "Gig, full-time and contract — talent solutions for every business stage.",
    color: GREEN,
    to: "/services/staffing",
  },
  {
    icon: HeartIcon,
    title: "People-First Approach",
    desc: "We care about careers and culture, not just filling seats.",
    color: AMBER,
    to: "/about",
  },
];
