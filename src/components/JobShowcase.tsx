"use client";

import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  BarChartIcon,
  BookIcon,
  BriefcaseIcon,
  ClockIcon,
  GraduationCapIcon,
  LaptopIcon,
  OfficeIcon,
  RocketIcon,
  SearchIcon,
  ShieldIcon,
  type IconType,
} from "@/components/icons8";

import Image from "next/image";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { Link } from "@/compat/router";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { whatsappLink } from "@/lib/whatsapp";
import { formatJobCount } from "@/lib/stats";
import { useBoard } from "@/components/HeroLive";
import { JOB_TYPES, matchesFilter, parseFilterList, WORK_MODES, type Job } from "@/lib/jobs";

type RatingCard = {
  title: string;
  subtitle: string;
  /** Live count label ("12 jobs"); undefined while stats are loading. */
  jobCount?: string;
  icon: IconType;
  accent: string;
  href: string;
  image: string;
  /** Link text on the card, in the visitor's own voice. */
  cta: string;
};

/** Jobs the card's own link lists: the /jobs?type=…&mode=… page applies exactly this filter to the same board. */
const countForHref = (jobs: Job[], href: string) => {
  const query = new URLSearchParams(href.split("?")[1] ?? "");
  const types = parseFilterList(query.get("type"), JOB_TYPES);
  const modes = parseFilterList(query.get("mode"), WORK_MODES);
  return jobs.filter((job) => matchesFilter(job, types, modes)).length;
};

// The three logo colours, plus teal so the four steps below each have their own.
const NAVY = "#264a7f";
const GREEN = "#69a44f";
const AMBER = "#e59f56";
const TEAL = "#0f766e";

/** A card with its live count; an empty category says so and opens the whole board instead of an empty list. */
export const withOpenings = (card: RatingCard, jobs: Job[]): RatingCard => {
  const n = countForHref(jobs, card.href);
  return n > 0
    ? { ...card, jobCount: formatJobCount(n) }
    : { ...card, subtitle: "No openings here right now. See what else is open today.", cta: "See all open jobs", href: "/jobs" };
};

// Each card lands on the jobs list already filtered for its category — the
// `type` / `mode` params are read by JobsScreen, same as `search`.
//
// Counts are LIVE (the board, counted with the /jobs filter). They used to be literals — "120+ jobs"
// on a board where that filter returned five — and the mismatch between the
// badge and the page it opened was the single most trust-damaging thing in the
// site audit. The badge is simply omitted until the number is known.
const jobProfiles: RatingCard[] = [
  { title: "Office jobs", subtitle: "A steady role, a good team and a clear path ahead.", cta: "Find my office job", icon: OfficeIcon, accent: NAVY, href: "/jobs?type=Full-time", image: "/images/jobs/office.webp" },
  { title: "Work from home", subtitle: "Do good work without leaving your family or your city.", cta: "Find work from home", icon: LaptopIcon, accent: GREEN, href: "/jobs?mode=Remote", image: "/images/jobs/home.webp" },
  { title: "Freelance and contract", subtitle: "Your skill, your projects, your terms.", cta: "Find my next project", icon: RocketIcon, accent: AMBER, href: "/jobs?type=Contract", image: "/images/jobs/freelance.webp" },
  { title: "Internships", subtitle: "Your first step, with someone to guide you.", cta: "Start my career", icon: GraduationCapIcon, accent: NAVY, href: "/jobs?type=Internship", image: "/images/jobs/internship.webp" },
  { title: "Part-time work", subtitle: "Earn around your studies, home or main job.", cta: "Find part-time work", icon: ClockIcon, accent: GREEN, href: "/jobs?type=Part-time", image: "/images/hero/recruitkr-candidate-placement-handshake.webp" },
  { title: "Not sure yet?", subtitle: "See every open job and find what suits you.", cta: "Show me everything", icon: SearchIcon, accent: AMBER, href: "/jobs", image: "/images/hero/recruitkr-team-recruiters-jaipur.webp" },
];

const TEAM_FACES = [
  { name: "Nisha", image: "/team/nisha.jpg" },
  { name: "Komal", image: "/team/komal.jpg" },
  { name: "Aarti", image: "/team/aarti.jpg" },
  { name: "Ayush", image: "/team/ayush.jpg" },
];

// `short` is the phone copy. The four stages have to fit one viewport there, so
// rather than clamping the full sentence and cutting it mid-thought, each stage
// carries a written-short version that still says something on its own.
const solutionCards: {
  title: string;
  description: string;
  short: string;
  bullets: string[];
  icon: IconType;
  accent: string;
}[] = [
  {
    title: "Access",
    description: "Open doors to curated opportunities with instant visibility across hiring channels.",
    short: "Curated openings, visible across every hiring channel.",
    bullets: ["Talent discovery", "Fast onboarding", "Smart matching"],
    icon: ShieldIcon,
    accent: NAVY,
  },
  {
    title: "Train",
    description: "Build workforce confidence with guided learning, skill development and readiness support.",
    short: "Guided learning that gets people job-ready.",
    bullets: ["Skill roadmaps", "Career coaching", "Interview prep"],
    icon: BookIcon,
    accent: GREEN,
  },
  {
    title: "Recruit",
    description: "Hire faster with structured pipelines, quality screening and recruiter-first workflows.",
    short: "Structured pipelines and screening that hire faster.",
    bullets: ["Shortlisting", "Candidate tracking", "Seamless outreach"],
    icon: BriefcaseIcon,
    accent: AMBER,
  },
  {
    title: "Manage",
    description: "Stay in control with performance insights, team coordination and growth planning.",
    short: "Performance insight and planning after the hire.",
    bullets: ["Progress tracking", "Team visibility", "Retention planning"],
    icon: BarChartIcon,
    accent: TEAL,
  },
];

function JobCountBadge({ jobCount, accent }: { jobCount: string; accent: string }) {
  return (
    <div
      className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
      style={{ backgroundColor: `${accent}1a`, color: accent }}
    >
      {jobCount}
    </div>
  );
}

function CategoryCard({ card }: { card: RatingCard }) {
  const Icon = card.icon;
  return (
    <Link
      to={card.href}
      style={{ "--accent": card.accent } as CSSProperties}
      className="group/card relative flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all duration-300 hover:-translate-y-1.5 hover:border-[color:var(--accent)] hover:shadow-[0_20px_45px_-20px_var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] focus-visible:ring-offset-2 sm:rounded-3xl"
    >
      {/* Photo header. The gradient is what keeps the white badge and the icon
          legible — these are candid photos, so their top-right corner can be
          any brightness. The image scales slightly on hover, the card itself
          lifts; both are cheap transforms, no layout work. */}
      <div className="relative h-40 w-full shrink-0 overflow-hidden sm:h-44">
        <Image
          src={card.image}
          alt=""
          aria-hidden
          fill
          sizes="(max-width: 640px) 80vw, 340px"
          className="object-cover object-[50%_30%] transition-transform duration-500 group-hover/card:scale-105"
        />
        <span
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent"
        />
        {card.jobCount ? (
          <div className="absolute right-3 top-3">
            <JobCountBadge jobCount={card.jobCount} accent={card.accent} />
          </div>
        ) : null}
      </div>

      <div className="relative flex flex-1 flex-col p-4 pt-8 sm:p-5 sm:pt-9">
        {/* Icon badge straddles the photo edge and ties the header to the body.
            It lives in the body: the photo box clips anything that overhangs it. */}
        <span
          className="absolute -top-6 left-4 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-100 shadow-md transition-transform duration-300 group-hover/card:scale-110 sm:h-12 sm:w-12 sm:rounded-2xl"
          style={{ backgroundColor: "#fff", color: card.accent }}
        >
          <Icon size={30} />
        </span>
        <h3 className="font-bold text-slate-900 transition-colors duration-200 group-hover/card:text-[color:var(--accent)] text-base sm:text-lg">
          {card.title}
        </h3>
        <p className="mb-4 mt-1.5 text-sm leading-6 text-slate-500">{card.subtitle}</p>

        {/* mt-auto keeps the footer rows aligned across cards when a subtitle wraps. */}
        {/* Brand blue, not the card accent: green/amber text on white fails AA (2.2–3:1). */}
        <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-rk-brand">
          {card.cta}
          <ArrowRight size={15} className="transition-transform duration-200 group-hover/card:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}

// Continuously auto-scrolling rail. The list is rendered twice and the scroll
// position wraps at the halfway mark, so the loop is seamless — there is never
// a visible jump back to the start.
//
// It drives scrollLeft on a real overflow container rather than animating a
// transform, which is what keeps it swipeable: a drag, a trackpad gesture or an
// arrow click all just move the same scroll position, and the auto-scroll picks
// up from wherever the visitor left it. That also rules out CSS scroll-snap —
// snap-mandatory would fight the sub-pixel steps and yank the row back.
const AUTO_SCROLL_PX_PER_FRAME = 0.6;

function CategoryRail({ cards }: { cards: RatingCard[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  // Held in a ref, not state: the animation loop reads it every frame and must
  // not re-run the effect (or re-render the six cards) when it flips.
  const pausedRef = useRef(false);

  const setPaused = (value: boolean) => {
    pausedRef.current = value;
  };

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    // Honour the OS "reduce motion" setting — an endlessly moving row is
    // exactly the kind of thing that setting exists to stop. The rail stays
    // scrollable by hand.
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    // The position is accumulated here as a float rather than read back off the
    // element each frame. scrollLeft reads back rounded in several browsers, so
    // "scrollLeft = scrollLeft + 0.6" can round straight back to where it
    // started every frame and the rail sits dead still. Keeping our own float
    // means sub-pixel steps always accumulate into whole pixels.
    let position = el.scrollLeft;
    // What we last wrote, so a real user scroll can be told apart from the
    // rounding of our own write and the accumulator resynced to it.
    let lastWritten = position;
    let frame: number;

    const step = () => {
      // scrollWidth covers both copies, so half of it is one full list.
      const half = el.scrollWidth / 2;

      if (Math.abs(el.scrollLeft - lastWritten) > 2) {
        // The visitor swiped or hit an arrow — carry on from where they are.
        position = el.scrollLeft;
      }

      if (!pausedRef.current && half > 0) {
        position += AUTO_SCROLL_PX_PER_FRAME;
        // Subtracting rather than resetting to 0 keeps the fractional
        // remainder, so the wrap lands mid-card and reads as continuous.
        if (position >= half) position -= half;
        el.scrollLeft = position;
        lastWritten = el.scrollLeft;
      }

      frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);

  const scrollByCard = (direction: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? el.clientWidth;
    el.scrollBy({ left: direction * (step + 16), behavior: "smooth" });
  };

  return (
    <div
      role="region"
      // The visible heading is gone, so the rail names itself for screen
      // readers and shows up in the landmark list.
      aria-label="Opportunity categories"
      className="group/rail relative"
      // Pause while the visitor is reading or interacting — a card sliding out
      // from under the cursor mid-click is the classic marquee failure.
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Both fades stay on: the row loops, so there is always more in each
          direction. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-white to-transparent sm:w-12"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-white to-transparent sm:w-12"
      />

      <div
        ref={trackRef}
        // px-4 -mx-4 lets the cards bleed to the screen edge on a phone while
        // still starting flush with the section's own gutter.
        className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Second pass is presentational only — aria-hidden so the six
            categories aren't announced twice, and inert so tabbing doesn't walk
            through duplicate links. */}
        {[0, 1].flatMap((copy) =>
          cards.map((card) => (
            <div
              key={`${copy}-${card.title}`}
              aria-hidden={copy === 1}
              className="w-[78vw] max-w-[320px] shrink-0 sm:w-[320px]"
              {...(copy === 1 ? { inert: "" as unknown as boolean } : {})}
            >
              <CategoryCard card={card} />
            </div>
          )),
        )}
      </div>

      {/* Arrows are pointer-device affordances — on touch you just swipe, and
          they'd only cover the cards. They never disable now: the row loops, so
          there is no end to reach. */}
      <div className="mt-5 hidden items-center justify-center gap-3 sm:flex">
        <button
          type="button"
          onClick={() => scrollByCard(-1)}
          aria-label="Previous categories"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-[#264a7f] hover:text-[#264a7f]"
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          onClick={() => scrollByCard(1)}
          aria-label="Next categories"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-[#264a7f] hover:text-[#264a7f]"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

export default function JobShowcase() {
  const jobs = useBoard();
  const cards = useMemo<RatingCard[]>(
    () => (jobs ? jobProfiles.map((card) => withOpenings(card, jobs)) : jobProfiles),
    [jobs],
  );
  return (
    <section className="bg-white py-14 sm:py-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal as="div" className="mx-auto mb-8 max-w-2xl text-center sm:mb-10">
          <h2 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
            Kaam aapka, <span className="text-[#264a7f]">saath hamara</span>
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
            What kind of work fits your life right now? Pick one, and we&apos;ll help you
            get there. It&apos;s always free for job seekers.
          </p>
        </Reveal>

        <div className="mb-12 sm:mb-14">
          <CategoryRail cards={cards} />
        </div>

        {/* Real people from the team, so the offer of help has faces on it. */}
        <div className="mx-auto mb-12 flex max-w-4xl flex-col items-center gap-4 rounded-3xl bg-slate-50 p-5 text-center ring-1 ring-slate-200 sm:mb-14 sm:flex-row sm:gap-6 sm:text-left">
          <div className="flex shrink-0 -space-x-3">
            {TEAM_FACES.map((person) => (
              <span key={person.name} className="relative h-14 w-14 overflow-hidden rounded-full ring-[3px] ring-white">
                <Image src={person.image} alt={person.name} fill sizes="56px" className="origin-[50%_38%] scale-[1.7] object-cover object-[50%_25%]" />
              </span>
            ))}
          </div>
          <div className="flex-1">
            <p className="font-heading text-base font-bold text-slate-900 sm:text-lg">
              Confused? Talk to us, in Hindi or English.
            </p>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Nisha, Komal, Aarti and Ayush are part of our team in Jaipur.
            </p>
          </div>
          <a
            href={whatsappLink("Hi RecruitKr, I need help choosing the right job.")}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-[#264a7f] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1f3d69] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#264a7f] focus-visible:ring-offset-2"
          >
            Chat on WhatsApp
            <ArrowRight aria-hidden size={15} />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>

        {/* Access → Train → Recruit → Manage is a sequence, not four unrelated
            services, so each stage is numbered and the four sit on one
            connector line at desktop width.

            The layout is driven by the phone case: stacked full-width cards ran
            well past one viewport, so on mobile this is a 2×2 grid of compact
            tiles — short copy, bullets collapsed to a single dot-separated line
            — which fits under the heading without scrolling. From `sm` up the
            tiles get the full sentence and the bullets become chips. */}
        <div className="mt-2 border-t border-slate-200 pt-10 sm:pt-16">
          <Reveal as="div" className="mx-auto max-w-2xl text-center">
            <h3 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
              From <span className="text-[#264a7f]">Development</span> to{" "}
              <span className="text-[#69a44f]">Deployment</span>
            </h3>
            <p className="mx-auto mt-2.5 max-w-xl text-[13px] leading-relaxed text-slate-600 sm:mt-3 sm:text-base">
              Helping job seekers find jobs and employers hire the right people.
            </p>
          </Reveal>

          <RevealGroup className="relative mt-6 grid auto-rows-fr grid-cols-2 gap-3 sm:mt-12 sm:gap-5 lg:grid-cols-4 lg:gap-6">
            {/* Desktop connector. It's drawn behind the tiles, which are opaque,
                so it only shows through the gaps between them — reads as one
                line threading the four stages rather than a rule across the
                cards. top-[52px] lands on the icon badge's centre. */}
            <span
              aria-hidden
              className="absolute inset-x-0 top-[52px] hidden h-px bg-gradient-to-r from-[#264a7f]/30 via-[#69a44f]/40 to-[#e59f56]/30 lg:block"
            />

            {solutionCards.map((card, index) => {
              const Icon = card.icon;

              return (
                // The motion wrapper stays outside the card: framer-motion
                // writes an inline `transform` for the entrance animation,
                // which would win over a Tailwind hover:-translate on the same
                // element. Two elements, two transforms, no fight.
                <RevealItem key={card.title} className="relative z-10 h-full">
                  <div
                    style={{ "--accent": card.accent } as CSSProperties}
                    // Hover only for a real mouse: on touch it sticks after a tap and leaves one card raised.
                    className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white p-3.5 ring-1 ring-slate-200 transition-all duration-300 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[0_18px_40px_-22px_var(--accent)] [@media(hover:hover)_and_(pointer:fine)]:hover:ring-[color:var(--accent)] sm:rounded-3xl sm:p-5"
                  >
                    {/* Accent cap — the one place each stage's colour reads at
                        full strength, so the four are distinguishable at a
                        glance without tinting the whole tile. */}
                    <span
                      aria-hidden
                      className="absolute inset-x-0 top-0 h-1 bg-[color:var(--accent)]"
                    />
                    {/* Step number as a watermark: carries the order without
                        spending a row of vertical space on a badge. */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute right-3.5 top-3.5 font-heading text-4xl font-extrabold leading-none text-slate-300 sm:right-5 sm:top-5 sm:text-5xl"
                    >
                      {index + 1}
                    </span>

                    <span
                      className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110 sm:mb-3.5 sm:h-12 sm:w-12 sm:rounded-2xl"
                      style={{ backgroundColor: `${card.accent}14`, color: card.accent }}
                    >
                      <Icon className="h-6 w-6 sm:h-8 sm:w-8" />
                    </span>

                    <h4 className="font-heading text-[15px] font-bold text-slate-900 sm:text-lg">
                      {card.title}
                    </h4>

                    <p className="mt-1 text-xs leading-[1.45] text-slate-600 sm:hidden">
                      {card.short}
                    </p>
                    <p className="mt-1.5 hidden text-sm leading-6 text-slate-600 sm:block">
                      {card.description}
                    </p>

                    {/* Same three phrases either way — a dot-separated line on
                        a phone, where three chips in a half-width column would
                        wrap to three rows, and chips from `sm` up where they
                        fit. */}
                    <p className="mt-2 text-xs leading-[1.5] text-slate-500 sm:hidden">
                      {card.bullets.join(" · ")}
                    </p>
                    <ul className="mt-auto hidden flex-wrap gap-1.5 pt-3 sm:flex">
                      {card.bullets.map((item) => (
                        <li
                          key={item}
                          className="rounded-full border px-2.5 py-1 text-xs font-medium text-slate-700"
                          style={{ borderColor: `${card.accent}33`, backgroundColor: `${card.accent}0f` }}
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </RevealItem>
              );
            })}
          </RevealGroup>
        </div>
      </div>
    </section>
  );
}
