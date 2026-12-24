"use client";

import { ArrowRight } from "lucide-react";
import {  } from "@/components/icons8";
import { Link } from "@/compat/router";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { serifAccent } from "@/fonts/serifAccent";
import { usps } from "@/lib/usps";

/**
 * Condensed "why RecruitKr" block for the home page.
 *
 * The cards come from src/lib/usps.ts, shared with `WhyRecruitkrSection` (the
 * /why-us page) — these are claims about what the company offers, so the home
 * page should not state them in stronger or different terms.
 *
 * What is deliberately NOT carried over is that section's stat row ("10,000+
 * successful placements", "500+ hiring partners", "98% client satisfaction").
 * The home page already runs its own numbers in `Placement` ("100+ candidates
 * placed", "50+ hiring companies", from src/lib/trackRecord.ts) and the two sets flatly contradict each
 * other. Putting both on one page would show the visitor 100+ and 10,000+
 * placements a screen apart.
 *
 * Layout note: every other home section is a centred header over a full-width
 * grid. This one splits — header pinned on the left, cards scrolling past on
 * the right — so the page has a change of rhythm at its midpoint instead of a
 * seventh identical stack, and so the "recruitment to retention" claim stays on
 * screen while the visitor reads the six things that back it up.
 */

/** Short names for the services listed on /services/hr, in lifecycle order. */
const stages = ["Recruitment", "Onboarding", "Payroll", "Performance", "Retention"];

export default function HomeWhyUs() {
  return (
    <section className="relative overflow-hidden border-y border-slate-100 bg-slate-50 py-14 sm:py-20">
      {/* Two soft brand washes bleeding in from the edges — enough to stop the
          flat slate-50 band reading as a plain grey box, faint enough that the
          white cards keep their contrast. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-[#264a7f]/[0.07] blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-[#e59f56]/[0.09] blur-3xl"
      />

      <div className="container relative mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid items-start gap-9 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.3fr)] lg:gap-14 xl:gap-20">
          {/* Sticky only from lg up: on a phone the column is just the header
              stacked above the cards, and pinning it there would eat the
              viewport the cards need. */}
          <Reveal as="div" className="text-center lg:sticky lg:top-28 lg:text-left">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#264a7f]/20 bg-[#264a7f]/10 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#264a7f]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#264a7f]" />
              Why RecruitKr
            </span>
            <h2 className="mt-4 font-heading text-2xl font-extrabold tracking-tight text-slate-900 sm:mt-5 sm:text-3xl lg:text-[2.6rem] lg:leading-[1.12]">
              One HR partner, from{" "}
              <span className={`${serifAccent.className} text-[1.1em] text-[#264a7f]`}>recruitment to retention</span>
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:mt-4 sm:text-base lg:mx-0">
              More than a job board — what you get when you hire or job-hunt with us.
            </p>

            <ol
              aria-label="What we cover, in order"
              className="mt-5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1.5 text-[13px] font-semibold text-[#264a7f] lg:justify-start"
            >
              {stages.map((stage, i) => (
                <li key={stage} className="flex items-center gap-1.5">
                  {stage}
                  {i < stages.length - 1 && <ArrowRight aria-hidden size={13} className="text-[#69a44f]" />}
                </li>
              ))}
            </ol>

            {/* Brand rule under the copy: centred with the text on mobile,
                anchored left once the column is. */}
            <span className="mx-auto mt-6 hidden h-1 w-16 rounded-full bg-gradient-to-r from-[#264a7f] via-[#69a44f] to-[#e59f56] lg:mx-0 lg:block" />

            <div className="mt-6 flex flex-col items-center gap-2 sm:mt-8 lg:items-start">
              <Link
                to="/services/hr"
                className="group inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#264a7f] px-6 text-sm font-semibold text-white shadow-[0_14px_30px_-16px_rgba(38,74,127,0.9)] transition-all duration-300 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#1d3a66]"
              >
                See our end-to-end HR service
                <ArrowRight aria-hidden size={16} className="transition-transform duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-1" />
              </Link>
              <Link
                to="/why-us"
                className="inline-flex min-h-[44px] items-center px-3 text-sm font-semibold text-[#264a7f] underline underline-offset-4 lg:px-0"
              >
                More about how we work
              </Link>
            </div>
          </Reveal>

          {/* On a phone each point is one compact row — icon left, title and
              copy in the middle, arrow right.
              From `sm` up the same markup becomes the stacked card grid. */}
          <RevealGroup className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-4 lg:gap-5">
            {usps.map((usp) => {
              const Icon = usp.icon;
              return (
                <RevealItem key={usp.title} className="h-full">
                  <Link
                    to={usp.to}
                    prefetch={false}
                    style={{ "--accent": usp.color } as React.CSSProperties}
                    className="group relative flex h-full items-center gap-3 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 transition-all duration-300 active:bg-slate-50 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1.5 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[color:var(--accent)] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[0_22px_45px_-26px_var(--accent)] sm:block sm:rounded-3xl sm:p-5"
                  >
                    {/* Accent wash that fades in from the top-right on hover —
                        the card picks up its own colour rather than every card
                        lighting up the same way. */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -right-10 -top-10 h-24 w-24 rounded-full bg-[color:var(--accent)] opacity-0 blur-2xl transition-opacity duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-[0.14]"
                    />
                    <span
                      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110 sm:mb-3.5 sm:h-12 sm:w-12 sm:rounded-2xl"
                      style={{
                        backgroundColor: `${usp.color}14`,
                        color: usp.color,
                        boxShadow: `inset 0 0 0 1px ${usp.color}29`,
                      }}
                    >
                      <Icon className="h-6 w-6 sm:h-8 sm:w-8" />
                    </span>
                    <div className="relative min-w-0 flex-1">
                      <h3 className="font-heading text-sm font-bold leading-tight text-slate-900 sm:text-base">
                        {usp.title}
                      </h3>
                      <p className="mt-1 text-[13px] leading-[1.45] text-slate-600 sm:mt-1.5 sm:text-sm sm:leading-6">
                        {usp.desc}
                      </p>
                    </div>
                    <ArrowRight
                      aria-hidden
                      size={18}
                      className="shrink-0 text-[#264a7f] transition-transform duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-1 sm:absolute sm:right-5 sm:top-5"
                    />
                  </Link>
                </RevealItem>
              );
            })}
          </RevealGroup>
        </div>
      </div>
    </section>
  );
}
