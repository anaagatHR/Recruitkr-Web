"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CONFIDENTIAL_EMPLOYER, displayCompany, fetchJobs, type Job } from "@/lib/jobs";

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

export function HeroLiveBadge({ className }: { className: string }) {
  const jobs = useBoard();
  const live = jobs && liveLabel(jobs);
  if (!live) return null;
  return (
    <Link href="/jobs" className={className}>
      <span aria-hidden className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rk-accent-bright opacity-75 motion-reduce:animate-none" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rk-accent-bright" />
      </span>
      <span>
        Live <span aria-hidden>—</span> {live}
      </span>
    </Link>
  );
}

/** Hiring companies: names from live listings. Hidden below two, which reads as thin rather than proof. */
export function HiringNow() {
  const jobs = useBoard();
  const companies = Array.from(new Set((jobs ?? []).map(displayCompany))).filter((c) => c !== CONFIDENTIAL_EMPLOYER);
  if (companies.length < 2) return null;
  return (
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
  );
}
