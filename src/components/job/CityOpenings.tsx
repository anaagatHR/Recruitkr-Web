"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import JobCard from "@/components/job/JobCard";
import { fetchJobs, type Job } from "@/lib/jobs";
import { cityBoard, getCity, type CityBoard } from "@/lib/locations";

/**
 * The openings block of a /jobs-in-<city> page. `initial` is the server's
 * answer; null means the server couldn't reach the API, so the browser loads
 * the board itself through the same-origin /api/v1 proxy (the path the
 * homepage strip uses), with a real error state if that fails too.
 */
export default function CityOpenings({ slug, initial }: { slug: string; initial: CityBoard<Job> | null }) {
  const [board, setBoard] = useState<CityBoard<Job> | null>(initial);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initial) return;
    let active = true;
    setFailed(false);
    fetchJobs().then(({ jobs, live }) => {
      if (!active) return;
      if (live) setBoard(cityBoard(jobs, slug));
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [initial, slug, attempt]);

  const name = getCity(slug)?.name ?? "this city";

  if (failed) {
    return (
      <section aria-labelledby="openings" className="container mx-auto px-4 py-10">
        <h2 id="openings" className="text-xl font-bold">
          Current openings
        </h2>
        <div role="alert" className="mt-4 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          <p>We couldn&apos;t load the openings just now.</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-4 inline-flex min-h-[44px] items-center rounded-full border border-border bg-card px-6 font-semibold text-foreground transition hover:border-primary hover:text-primary"
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  if (!board) {
    return (
      <section aria-labelledby="openings" aria-busy="true" className="container mx-auto px-4 py-10">
        <h2 id="openings" className="text-xl font-bold">
          Current openings
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl border border-border bg-muted/50" />
          ))}
        </div>
      </section>
    );
  }

  const { listed, fallback } = board;
  if (!listed.length && !fallback.length) return null;

  return (
    <section aria-labelledby="openings" className="container mx-auto px-4 py-10">
      <h2 id="openings" className="text-xl font-bold">
        {listed.length ? "Current openings" : "Latest openings across RecruitKr"}
      </h2>
      {!listed.length && (
        <p className="mt-1 text-sm text-muted-foreground">
          {/* The server-rendered header already says it when the server had the board. */}
          {!initial && `No open roles in ${name} right now. `}These roles are in other cities or open to candidates anywhere.
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(listed.length ? listed : fallback).map((job) => (
          <JobCard key={job.id} job={job} headingLevel={3} />
        ))}
      </div>
      <p className="mt-6 text-sm">
        <Link href="/jobs" className="font-semibold text-primary hover:underline">
          Browse all jobs on RecruitKr →
        </Link>
      </p>
    </section>
  );
}
