"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { OfficeIcon } from "@/components/icons8";
import { CARD_ACCENTS, industryVisual } from "@/lib/companyVisual";
import { fetchJobs, isOpen, type Job } from "@/lib/jobs";

/**
 * The hero's live numbers, read in the browser from the same board read the
 * other homepage sections share (fetchJobs, the whole board). They used to be
 * baked into the ISR HTML on the server, where a failed refresh kept the
 * build-time numbers ("64 openings") after jobs closed in the OS.
 */
export function useBoard(): Job[] | null {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  useEffect(() => {
    let active = true;
    fetchJobs().then(({ jobs: all, live }) => {
      if (active) setJobs(live ? all : null);
    });
    return () => {
      active = false;
    };
  }, []);
  return jobs;
}

const DAY_MS = 86_400_000;

/** "3 new jobs today" (rolling 24 hours), else "5 new this week", else the open count; null on an empty board. */
export function liveLabel(jobs: Job[]): string | null {
  const age = (job: Job) => Date.now() - Date.parse(job.postedAt);
  const today = jobs.filter((j) => age(j) < DAY_MS).length;
  if (today) return `${today} new ${today === 1 ? "job" : "jobs"} today`;
  const week = jobs.filter((j) => age(j) < 7 * DAY_MS).length;
  if (week) return `${week} new this week`;
  return jobs.length ? `${jobs.length} open ${jobs.length === 1 ? "role" : "roles"}` : null;
}

const LiveDot = () => (
  <span aria-hidden className="relative flex h-2.5 w-2.5">
    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rk-accent-bright opacity-75 motion-reduce:animate-none" />
    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rk-accent-bright" />
  </span>
);

export function HeroLiveBadge({ className }: { className: string }) {
  const jobs = useBoard();
  const live = jobs && liveLabel(jobs);
  if (!live) return null;
  return (
    <Link href="/jobs" className={className}>
      <LiveDot />
      <span>
        Live <span aria-hidden>—</span> {live}
      </span>
    </Link>
  );
}

/** Hiring companies: names and openings from live listings. Hidden below two, which reads as thin rather than proof. */
export function HiringNow() {
  const jobs = useBoard();
  const companies = new Map<string, Job[]>();
  for (const job of (jobs ?? []).filter(isOpen)) {
    const name = job.company.trim();
    if (name) companies.set(name, [...(companies.get(name) ?? []), job]);
  }
  if (companies.size < 2) return null;
  return (
    <div className="border-t border-rk-brand-tint bg-rk-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:gap-6 sm:px-6 lg:px-8">
        <h2 className="flex shrink-0 items-center gap-2 text-sm font-bold uppercase tracking-[0.16em] text-rk-accent">
          <LiveDot />
          Hiring now
        </h2>
        <ul className="flex min-w-0 flex-wrap gap-1.5 sm:gap-2">
          {Array.from(companies).slice(0, 10).map(([name, roles]) => {
            const Icon = industryVisual(roles[0])?.icon ?? OfficeIcon;
            return (
              <li key={name} className={`max-w-full ${CARD_ACCENTS.join(" ")}`}>
                <Link
                  href={`/jobs?search=${encodeURIComponent(name)}`}
                  prefetch={false}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--job-accent)] pl-2 pr-1.5 text-[13px] font-semibold text-white shadow-md outline-none transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2 sm:gap-2 sm:pl-2 sm:pr-2 sm:text-sm motion-reduce:transition-none"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white">
                    <Icon size={20} />
                  </span>
                  <span className="truncate">{name}</span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-rk-ink">
                    {roles.reduce((sum, job) => sum + job.openings, 0)} open
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
