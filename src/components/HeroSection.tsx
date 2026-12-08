import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import HeroCopy from "@/components/HeroCopy";
import { CONFIDENTIAL_EMPLOYER, displayCompany, type Job } from "@/lib/jobs";
import { type SiteStats } from "@/lib/siteStats";
import { whatsappLink } from "@/lib/whatsapp";

/**
 * Homepage hero: a Server Component. Counts and the "new today" figure come
 * from the API on the server (page.tsx, ISR), so the first HTML already says
 * what's live; no "Fetching today's openings…". Motion is a CSS bob on the
 * glass cards only: no timers, no image swapping, off under reduced motion.
 */

export const HERO_PHOTOS = {
  team: {
    src: "/images/hero/recruitkr-team-recruiters-jaipur.webp",
    alt: "RecruitKr recruiters reviewing candidate profiles together at the Jaipur office",
  },
  handshake: {
    src: "/images/hero/recruitkr-candidate-placement-handshake.webp",
    alt: "RecruitKr recruiter congratulating a placed candidate with a handshake",
  },
  recruiter: {
    src: "/images/hero/recruitkr-recruiter-video-interview.webp",
    alt: "RecruitKr recruiter conducting a video interview with a candidate",
  },
} as const;

const DAY_MS = 86_400_000;
const glass = "rounded-2xl border border-white/70 bg-white/85 shadow-[0_8px_30px_rgb(20_33_61/0.12)] backdrop-blur-md";
const float = "animate-[rk-float_6s_ease-in-out_infinite] motion-reduce:animate-none";
const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2";

/**
 * "3 new jobs today", else "5 new this week", else the open count; null on an empty board.
 * `open` is the board total: the jobs list is capped, so its length undercounts (it said
 * "50 open roles" beside the eyebrow's "67 verified openings").
 */
function liveLabel(jobs: Job[], open: number): string | null {
  const age = (job: Job) => Date.now() - Date.parse(job.postedAt);
  const today = jobs.filter((j) => age(j) < DAY_MS).length;
  if (today) return `${today} new ${today === 1 ? "job" : "jobs"} today`;
  const week = jobs.filter((j) => age(j) < 7 * DAY_MS).length;
  if (week) return `${week} new this week`;
  return open ? `${open} open ${open === 1 ? "role" : "roles"}` : null;
}

export default function HeroSection({ stats, jobs }: { stats: SiteStats | null; jobs: Job[] }) {
  const openings = stats?.activeJobs || jobs.length;
  const live = liveLabel(jobs, openings);
  const companies = Array.from(new Set(jobs.map(displayCompany))).filter((c) => c !== CONFIDENTIAL_EMPLOYER);

  return (
    <section aria-labelledby="hero-heading" className="relative isolate overflow-hidden bg-rk-canvas pt-24 sm:pt-28">
      {/* Dotted grid texture, CSS only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background-image:radial-gradient(rgb(29_78_137/0.13)_1px,transparent_1.2px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
      />

      <div className="mx-auto grid max-w-7xl gap-12 px-4 pb-14 sm:px-6 lg:grid-cols-[55fr_45fr] lg:items-center lg:gap-14 lg:px-8 lg:pb-20">
        <HeroCopy openings={openings} />

        <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-rk-brand-tint shadow-[0_8px_30px_rgb(20_33_61/0.08)] lg:aspect-[6/5]">
            <Image
              src={HERO_PHOTOS.team.src}
              alt={HERO_PHOTOS.team.alt}
              fill
              priority
              fetchPriority="high"
              sizes="(min-width:1024px) 45vw, 100vw"
              quality={72}
              className="object-cover object-[58%_35%]"
            />
          </div>

          {live && (
            <Link
              href="/jobs"
              className={`${glass} ${float} ${focusRing} absolute bottom-4 left-4 inline-flex min-h-[44px] items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-rk-ink lg:-left-8 lg:bottom-auto lg:top-8`}
            >
              <span aria-hidden className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rk-accent-bright opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rk-accent-bright" />
              </span>
              <span>
                Live <span aria-hidden>—</span> {live}
              </span>
            </Link>
          )}

          <div className={`${glass} ${float} absolute -bottom-6 right-4 hidden max-w-[17rem] items-center gap-3 p-3 pr-4 [animation-delay:-3s] sm:flex lg:-right-4`}>
            <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full ring-2 ring-white">
              <Image src={HERO_PHOTOS.handshake.src} alt={HERO_PHOTOS.handshake.alt} fill sizes="48px" className="object-cover object-[48%_40%]" />
            </span>
            <span className="text-sm leading-snug">
              <span className="flex items-center gap-1 font-semibold text-rk-ink">
                <ShieldCheck aria-hidden size={15} className="text-rk-accent" />
                Verified employers only
              </span>
              <span className="text-rk-muted">Every job is checked by our recruiters</span>
            </span>
          </div>

          <a
            href={whatsappLink("Hi RecruitKr, I'd like to talk to a recruiter about jobs.")}
            target="_blank"
            rel="noopener noreferrer"
            className={`${glass} ${focusRing} group absolute -bottom-8 -left-8 hidden items-center gap-3 rounded-full p-1.5 pr-5 xl:flex`}
          >
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full ring-2 ring-rk-accent-bright">
              <Image src={HERO_PHOTOS.recruiter.src} alt="" fill sizes="56px" className="object-cover object-[50%_30%]" />
            </span>
            <span className="text-sm font-semibold text-rk-brand">
              Talk to a recruiter
              <ArrowRight aria-hidden size={15} className="ml-1 inline transition-transform group-hover:translate-x-1" />
              <span className="sr-only"> on WhatsApp (opens in a new tab)</span>
            </span>
          </a>
        </div>
      </div>

      {/* Hiring companies: names from live listings. Hidden below two, which reads as thin rather than proof. */}
      {companies.length >= 2 && (
        <div className="border-t border-rk-brand-tint bg-rk-surface">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:gap-6 sm:px-6 lg:px-8">
            <h2 className="shrink-0 text-xs font-semibold uppercase tracking-[0.16em] text-rk-muted">Hiring now</h2>
            <ul className="flex flex-wrap gap-2">
              {companies.slice(0, 10).map((name) => (
                <li key={name} className="rounded-full bg-rk-brand-tint px-3.5 py-1.5 text-sm font-semibold text-rk-brand">
                  {name}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
