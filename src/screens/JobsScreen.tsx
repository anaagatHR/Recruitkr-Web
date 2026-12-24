"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, MapPin, SlidersHorizontal, Loader2 } from "lucide-react";
import { useLocation } from "@/compat/router";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import JobCard from "@/components/job/JobCard";
import FomoTicker from "@/components/job/FomoTicker";
import { CITIES, matchCity } from "@/lib/locations";
import { fetchJobs, fetchJobsPage, JOB_TYPES, matchesFilter, matchesSearch, JOBS_PAGE_SIZE as PAGE_SIZE, parseFilterList, pluralize, remoteAsMode, WORK_MODES, type Job } from "@/lib/jobs";

// `?type=` / `?mode=` preset the filter chips, so the homepage category cards can
// deep-link straight into a filtered list. Unknown values are dropped.
const paramList = (search: string, key: string, allowed: readonly string[]): string[] =>
  parseFilterList(new URLSearchParams(search).get(key), allowed);
const filtersIn = (search: string) => remoteAsMode(paramList(search, "type", JOB_TYPES), paramList(search, "mode", WORK_MODES));

export default function JobsScreen({
  initialJobs = [],
  initialHasMore = true,
  initialTotal,
  initialPage = 1,
  totalPages = 1,
}: {
  initialJobs?: Job[];
  initialHasMore?: boolean;
  /** Board-wide total from the API, so the count line can say "68 jobs" not "12+ jobs". */
  initialTotal?: number;
  /** Server-rendered ?page= this view started from; infinite scroll continues after it. */
  initialPage?: number;
  totalPages?: number;
}) {
  const routeLocation = useLocation();
  const initialSearch = new URLSearchParams(routeLocation.search).get("search") ?? "";
  const urlFilters = filtersIn(routeLocation.search);
  /** Every open job, for searching and filtering: undefined while loading, null if it failed. */
  const [board, setBoard] = useState<Job[] | null>();
  const [jobs, setJobs] = useState<Job[]>(initialJobs);
  const [loading, setLoading] = useState(initialJobs.length === 0);
  const [query, setQuery] = useState(initialSearch);
  const [location, setLocation] = useState(new URLSearchParams(routeLocation.search).get("location") ?? "");
  const [activeTypes, setActiveTypes] = useState<string[]>(urlFilters.types);
  const [activeModes, setActiveModes] = useState<string[]>(urlFilters.modes);
  const [sort, setSort] = useState<"recent" | "salary">("recent");

  // Infinite scroll: pages load one at a time as the sentinel div nears the
  // viewport, instead of fetching the whole list up front. Refs mirror the
  // pieces of state the IntersectionObserver callback needs, so the observer
  // never acts on a stale closure.
  const [hasMore, setHasMore] = useState(initialJobs.length > 0 ? initialHasMore : true);
  const [total, setTotal] = useState<number | undefined>(initialTotal);
  const [loadingMore, setLoadingMore] = useState(false);
  /** The browser couldn't reach the API either: show a retry, never an empty or demo board. */
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pageRef = useRef(initialPage);
  const hasMoreRef = useRef(initialJobs.length > 0 ? initialHasMore : true);
  const fetchingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(new URLSearchParams(routeLocation.search).get("search") ?? "");
    setLocation(new URLSearchParams(routeLocation.search).get("location") ?? "");
    const { types, modes } = filtersIn(routeLocation.search);
    setActiveTypes(types);
    setActiveModes(modes);
  }, [routeLocation.search]);

  useEffect(() => {
    let active = true;
    fetchJobs().then(({ jobs, live }) => {
      if (active) setBoard(live ? jobs : null);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    // Server already provided page 1 — render it instantly, no client refetch.
    if (initialJobs.length > 0) return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    // A ?type= / ?mode= view needs the whole board, like the server-rendered one,
    // so its count matches the homepage category card that linked here.
    // window.location, not state: useLocation's search is still "" on the first render.
    const filtered = paramList(window.location.search, "type", JOB_TYPES).length > 0 || paramList(window.location.search, "mode", WORK_MODES).length > 0;
    const load = filtered
      ? fetchJobs().then(({ jobs, live }) => ({ jobs, live, hasMore: false, total: jobs.length }))
      : fetchJobsPage(initialPage, PAGE_SIZE);
    load.then(({ jobs, hasMore, live, total: apiTotal }) => {
      if (!active) return;
      setJobs(jobs);
      setTotal(apiTotal);
      setLoadError(!live);
      setLoading(false);
      setHasMore(hasMore);
      hasMoreRef.current = hasMore;
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const loadMore = useCallback(async () => {
    if (fetchingRef.current || !hasMoreRef.current) return;
    fetchingRef.current = true;
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const { jobs: more, hasMore: moreLeft, total: apiTotal, live } = await fetchJobsPage(next, PAGE_SIZE);
      // A failed page leaves the "Load more jobs" button in place to retry.
      if (!live) return;
      pageRef.current = next;
      if (apiTotal) setTotal(apiTotal);
      setJobs((prev) => {
        const seen = new Set(prev.map((job) => job.id));
        return [...prev, ...more.filter((job) => !seen.has(job.id))];
      });
      setHasMore(moreLeft);
      hasMoreRef.current = moreLeft;
    } finally {
      fetchingRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  const isFiltering = Boolean(query.trim() || location.trim() || activeTypes.length || activeModes.length);
  // The server sends one page, or only the jobs matching the URL's filter, so narrowing it (or undoing that) needs the whole board.
  const needsBoard = isFiltering || urlFilters.types.length > 0 || urlFilters.modes.length > 0;
  const source = needsBoard && board ? board : jobs;
  // A narrowed view only falls back to paging when the whole board could not be loaded.
  const canLoadMore = hasMore && (!needsBoard || board === null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || loading || !canLoadMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      // Start fetching well before the user reaches the bottom.
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, loading, canLoadMore]);

  // The server knows the page count when it rendered the list; after a browser-side load, the total does.
  const pageCount = totalPages > 1 ? totalPages : Math.ceil((total ?? 0) / PAGE_SIZE);

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) =>
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const filtered = useMemo(() => {
    // A known city name (the hero sends "Jaipur") filters like its landing page: Jaipur jobs store a neighbourhood, not the city.
    const city = CITIES.find((c) => c.name.toLowerCase() === location.trim().toLowerCase());
    let result = source.filter((job) => {
      const matchesLocation = !location.trim() || (city ? matchCity([job], city).length > 0 : job.location.toLowerCase().includes(location.trim().toLowerCase()));
      return matchesSearch(job, query) && matchesLocation && matchesFilter(job, activeTypes, activeModes);
    });
    result = [...result].sort((a, b) =>
      sort === "recent"
        ? new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime()
        : (b.salaryMax ?? 0) - (a.salaryMax ?? 0),
    );
    return result;
  }, [source, query, location, activeTypes, activeModes, sort]);
  // Until the whole board is in, a narrowed count or "No jobs match" could be wrong.
  const searching = isFiltering && board === undefined && (hasMore || filtered.length === 0);

  // min-h-[40px] keeps every filter chip a comfortable thumb target on a phone;
  // at py-1.5 they measured 34px, under the ~44px touch guideline.
  const chip = (active: boolean) =>
    `inline-flex min-h-[40px] items-center rounded-full border px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:border-dashed disabled:opacity-50 ${
      active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/40"
    }`;

  // Disabled rather than hidden, so the list below doesn't jump when the board arrives. Active chips stay clickable.
  const chipProps = (active: boolean, types: string[], modes: string[]) => {
    const empty = !active && board?.some((job) => matchesFilter(job, types, modes)) === false;
    return { type: "button", "aria-pressed": active, disabled: empty, title: empty ? "No openings right now" : undefined, className: chip(active) } as const;
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      {/* <main id="main">: the page had no main landmark, so screen-reader users had no
          way to skip the nav and jump to the board. It wraps the hero and the
          results but not the Navbar/Footer, which are their own landmarks. */}
      <main id="main">
      {/* Search hero */}
      <section className="border-b border-border bg-muted/40 pt-24 pb-8">
        <div className="container mx-auto px-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-heading text-2xl font-bold sm:text-3xl">Find your next job</h1>
            {/* Counted from the results actually on screen, so the line stays
                true as the visitor filters. */}
            <FomoTicker jobs={filtered} />
          </div>
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3">
              <Search size={18} className="text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Job title, company or skill"
                aria-label="Search by job title, company or skill"
                type="search"
                enterKeyHint="search"
                className="w-full bg-transparent py-3 text-base outline-none sm:text-sm"
              />
            </div>
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3">
              <MapPin size={18} className="text-muted-foreground" />
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location"
                aria-label="Filter by location"
                autoComplete="address-level2"
                className="w-full bg-transparent py-3 text-base outline-none sm:text-sm"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="py-8">
        <div className="container mx-auto grid gap-8 px-4 lg:grid-cols-[260px_1fr]">
          {/* Filters */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:h-fit">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <SlidersHorizontal size={16} /> Filters
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Job type</p>
              <div className="flex flex-wrap gap-2">
                {JOB_TYPES.filter((t) => t !== "Remote").map((t) => (
                  <button key={t} {...chipProps(activeTypes.includes(t), [t], activeModes)} onClick={() => toggle(activeTypes, setActiveTypes, t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Work mode</p>
              <div className="flex flex-wrap gap-2">
                {WORK_MODES.map((m) => (
                  <button key={m} {...chipProps(activeModes.includes(m), activeTypes, [m])} onClick={() => toggle(activeModes, setActiveModes, m)}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Results */}
          <div>
            <div className="mb-4 flex items-center justify-between">
              {/* Exact counts. This used to read "1+ job found" — the "+" was a
                  guess about pages not yet loaded. Now: "12 of 68 jobs" while
                  more are available, "68 jobs found" once they're all in, and
                  the plain filtered count when the visitor has narrowed it. */}
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {loading || searching
                  ? "Loading jobs..."
                  : loadError
                    ? "Jobs couldn't be loaded"
                  : isFiltering
                    ? `${pluralize(filtered.length, "job")} match your filters`
                    : canLoadMore && total && total > filtered.length
                      ? `Showing ${filtered.length} of ${pluralize(total, "job")}`
                      : `${pluralize(filtered.length, "job")} found`}
              </p>
              <select
                // The control has no visible <label> — its meaning comes from
                // the selected option text — so screen readers announced it as
                // an unnamed combo box.
                aria-label="Sort jobs"
                value={sort}
                onChange={(e) => setSort(e.target.value as "recent" | "salary")}
                className="rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none"
              >
                <option value="recent">Most recent</option>
                <option value="salary">Highest salary</option>
              </select>
            </div>

            {loading || (searching && filtered.length === 0) ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-56 animate-pulse rounded-2xl border border-border bg-muted/50" />
                ))}
              </div>
            ) : loadError ? (
              <div role="alert" className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
                <p>We couldn&apos;t load the job board just now. Check your connection and try again.</p>
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="mt-4 inline-flex min-h-[44px] items-center rounded-full border border-border bg-card px-6 text-sm font-semibold text-foreground transition hover:border-primary hover:text-primary"
                >
                  Try again
                </button>
              </div>
            ) : filtered.length === 0 && !canLoadMore ? (
              <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
                {isFiltering ? "No jobs match your filters. Try widening your search." : "No open jobs right now. New openings are added every week."}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {/* h2: these cards sit directly under the page h1, with no
                    section heading between, so h3 would skip a level. */}
                {filtered.map((job) => (
                  <JobCard key={job.id} job={job} headingLevel={2} />
                ))}
              </div>
            )}

            {/* Infinite-scroll sentinel: when this row nears the viewport the
                next page is fetched and appended. The explicit button is the
                keyboard / reduced-data fallback — and the thing that makes
                the remaining pages reachable at all when IntersectionObserver
                never fires (print, some in-app browsers). */}
            {!loading && canLoadMore && (
              <div ref={sentinelRef} className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                {loadingMore ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Loading more jobs…
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-card px-6 text-sm font-semibold text-foreground transition hover:border-primary hover:text-primary"
                  >
                    Load more jobs
                  </button>
                )}
              </div>
            )}
            {/* Crawlable pagination: plain <a href> links, so every listing is
                reachable without JavaScript or the infinite-scroll observer. */}
            {!isFiltering && pageCount > 1 && (
              <nav aria-label="Job pages" className="flex flex-wrap items-center justify-center gap-2 py-4 text-sm">
                {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                  <a
                    key={n}
                    href={n === 1 ? "/jobs" : `/jobs?page=${n}`}
                    aria-current={n === initialPage ? "page" : undefined}
                    className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border px-3 ${
                      n === initialPage ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {n}
                  </a>
                ))}
              </nav>
            )}
            {!loading && !searching && !canLoadMore && filtered.length > 0 && (
              <p className="py-8 text-center text-xs text-muted-foreground">
                You&apos;ve seen all {pluralize(filtered.length, "job")}.
              </p>
            )}
          </div>
        </div>
      </section>
      </main>

      <Footer />
    </div>
  );
}
