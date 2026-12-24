"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Briefcase, CalendarClock, Loader2, MapPin, Users } from "lucide-react";

import {
  cardClass,
  EmptyState,
  inputClass,
  linkButtonClass,
  ListSkeleton,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/dashboard/ui";
import SearchBar from "@/components/search/SearchBar";
import { CARD_ACCENTS, jobVisual } from "@/lib/companyVisual";
import { salaryLabel } from "@/lib/format";
import {
  daysUntilDeadline,
  displayCompany,
  formatExperience,
  PLACEHOLDER_LOCATION,
  plausibleSalary,
  pluralize,
  scoreJobMatch,
} from "@/lib/jobs";
import { fetchJobSuggestions } from "@/lib/search";

export type MissingProfileField = { key: string; label: string; weight: number };

export type ProfileGateSummary = {
  score: number;
  threshold: number;
  canApply: boolean;
  missingRequired: MissingProfileField[];
};

export type CandidateJob = {
  _id: string;
  jobTitle: string;
  jobLocation: string;
  employmentType: string;
  minCtcLpa?: number;
  maxCtcLpa?: number;
  companyName?: string;
  openings?: number;
  canApply?: boolean;
  /** Why THIS candidate can't apply (server-computed by /jobs/for-me). */
  blockReason?: "JOB_CLOSED" | "ALREADY_APPLIED" | "PROFILE_INCOMPLETE" | null;
  applyDisabledReason?: string;
  description?: string;
  department?: string;
  experienceRequired?: string;
  qualification?: string;
  preferredIndustryBackground?: string;
  workModes?: string[];
  skills?: string[];
  applicationDeadline?: string;
};

export type CandidateJobsMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  applyGate?: { enabled: boolean } & Partial<ProfileGateSummary>;
};

export type JobFilters = { search: string; type: string; location: string; sort: "newest" | "match" };
export const NO_JOB_FILTERS: JobFilters = { search: "", type: "all", location: "all", sort: "newest" };

/** The API's stand-ins for "nobody filled this in" are not information, so they are never shown. */
const real = (value?: string) => {
  const text = value?.trim() ?? "";
  return /^not (specified|provided)$/i.test(text) || text === PLACEHOLDER_LOCATION ? "" : text;
};
const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean))).sort();

type Props = {
  jobs: CandidateJob[];
  meta: CandidateJobsMeta | null;
  /** The first page has not arrived yet. */
  loading: boolean;
  page: number;
  pageLoading: boolean;
  onPage: (page: number) => void;
  filters: JobFilters;
  setFilters: Dispatch<SetStateAction<JobFilters>>;
  preferences: { preferredRole?: string; preferredLocation?: string; skills?: string[] };
  applyingJobId: string | null;
  onApply: (job: CandidateJob) => void;
  onCompleteProfile: () => void;
};

const CandidateJobsTab = ({
  jobs, meta, loading, page, pageLoading, onPage, filters, setFilters, preferences, applyingJobId, onApply, onCompleteProfile,
}: Props) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { search, type, location, sort } = filters;
  const setFilter = (change: Partial<JobFilters>) => setFilters((prev) => ({ ...prev, ...change }));
  const filtering = Boolean(search.trim()) || type !== "all" || location !== "all";

  const types = useMemo(() => unique(jobs.map((job) => real(job.employmentType))), [jobs]);
  const locations = useMemo(() => unique(jobs.map((job) => real(job.jobLocation))), [jobs]);

  const { preferredRole, preferredLocation, skills } = preferences;
  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matching = jobs.filter(
      (job) =>
        (!query ||
          [job.jobTitle, job.companyName, job.department, job.jobLocation, job.description, ...(job.skills || [])].some((value) =>
            String(value ?? "").toLowerCase().includes(query),
          )) &&
        (type === "all" || real(job.employmentType) === type) &&
        (location === "all" || real(job.jobLocation) === location),
    );
    if (sort !== "match") return matching;
    // Stable sort: equal scores keep the newest-first order from the server.
    return matching
      .map((job, index) => ({ job, index, score: scoreJobMatch(job, { preferredRole, preferredLocation, skills }) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((entry) => entry.job);
  }, [jobs, search, type, location, sort, preferredRole, preferredLocation, skills]);

  const gate = meta?.applyGate;
  const missing = gate?.missingRequired ?? [];
  const totalPages = meta?.totalPages ?? 1;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <section aria-label="Search and filters" className={cardClass}>
        <h2 className="sr-only">Find jobs</h2>
        <SearchBar
          value={search}
          onChange={(value) => setFilter({ search: value })}
          onSubmit={(value) => setFilter({ search: value })}
          fetchSuggestions={fetchJobSuggestions}
          placeholder="Search job title or company"
        />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <select aria-label="Filter by location" value={location} onChange={(event) => setFilter({ location: event.target.value })} className={inputClass}>
            <option value="all">All locations</option>
            {locations.map((option) => <option key={option}>{option}</option>)}
          </select>
          <select aria-label="Filter by job type" value={type} onChange={(event) => setFilter({ type: event.target.value })} className={inputClass}>
            <option value="all">All job types</option>
            {types.map((option) => <option key={option}>{option}</option>)}
          </select>
          <select
            aria-label="Sort jobs"
            value={sort}
            onChange={(event) => setFilter({ sort: event.target.value === "match" ? "match" : "newest" })}
            className={`${inputClass} col-span-2 sm:col-span-1`}
          >
            <option value="newest">Newest first</option>
            <option value="match">Best match for me</option>
          </select>
        </div>
      </section>

      {gate?.enabled && gate.canApply === false && (
        <section aria-labelledby="jobs-gate" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100 sm:p-5">
          <h2 id="jobs-gate" className="text-base font-bold text-amber-950 dark:text-amber-100">Finish your profile to apply</h2>
          <p className="mt-1 text-sm leading-6">
            {missing.length > 0
              ? `Still needed: ${missing.slice(0, 3).map((field) => field.label.toLowerCase()).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""}.`
              : `Your profile is at ${gate.score}%. You need ${gate.threshold}% to apply.`}
          </p>
          <button type="button" onClick={onCompleteProfile} className={`${primaryButtonClass} mt-3 w-full sm:w-auto`}>
            Finish profile
          </button>
        </section>
      )}

      {loading ? (
        <ListSkeleton label="Loading jobs" />
      ) : (
        <>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p role="status" className="text-sm text-muted-foreground">
              {meta && meta.total > 0 &&
                (totalPages > 1
                  ? `${pluralize(shown.length, "job")} on page ${page} of ${totalPages}, ${meta.total} in all`
                  : `${pluralize(shown.length, "job")}`)}
            </p>
            {filtering && (
              <button type="button" onClick={() => setFilters((prev) => ({ ...NO_JOB_FILTERS, sort: prev.sort }))} className={linkButtonClass}>
                Clear filters
              </button>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {shown.map((job) => {
              const applied = job.blockReason === "ALREADY_APPLIED";
              const gated = job.blockReason === "PROFILE_INCOMPLETE";
              const closed = job.canApply === false && !applied && !gated;
              const applying = applyingJobId === job._id;
              const expanded = expandedId === job._id;
              const visual = jobVisual({ title: job.jobTitle, company: job.companyName ?? "", sector: job.department ?? "" });
              const Icon = visual.icon;
              const salary = plausibleSalary({ salaryMin: job.minCtcLpa, salaryMax: job.maxCtcLpa });
              const experience = formatExperience(job.experienceRequired);
              const place = real(job.jobLocation);
              const jobType = real(job.employmentType);
              const closesIn = daysUntilDeadline(job);
              const facts = [
                ["Work mode", job.workModes?.filter(real).join(", ")],
                ["Qualification", real(job.qualification)],
                ["Department", real(job.department)],
                ["Industry", real(job.preferredIndustryBackground)],
                ["Skills", job.skills?.filter(real).join(", ")],
                ["Last date", job.applicationDeadline ? new Date(job.applicationDeadline).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : ""],
              ].filter(([, value]) => value);

              return (
                <article
                  key={job._id}
                  aria-labelledby={`job-${job._id}-title`}
                  className={`${CARD_ACCENTS.join(" ")} relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-4 pt-5`}
                >
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[var(--job-accent)]" />
                  <div className="flex items-start gap-3">
                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--job-accent)_14%,white)]">
                      <Icon size={32} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 id={`job-${job._id}-title`} className="line-clamp-2 break-words text-base font-bold leading-snug text-foreground">
                        {job.jobTitle || "Job opening"}
                      </h3>
                      <p className="truncate text-sm text-muted-foreground">
                        {displayCompany({ company: job.companyName ?? "" })}
                        {visual.label && ` · ${visual.label}`}
                      </p>
                    </div>
                    {closesIn !== undefined && closesIn >= 0 && closesIn <= 7 && (
                      <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                        {closesIn === 0 ? "Closes today" : `${pluralize(closesIn, "day")} left`}
                      </span>
                    )}
                  </div>

                  <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    {place && <li className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden="true" className="shrink-0" /> {place}</li>}
                    {experience && <li className="inline-flex items-center gap-1"><Briefcase size={14} aria-hidden="true" className="shrink-0" /> {experience}</li>}
                    {jobType && <li className="inline-flex items-center gap-1"><CalendarClock size={14} aria-hidden="true" className="shrink-0" /> {jobType}</li>}
                    {Boolean(job.openings) && <li className="inline-flex items-center gap-1"><Users size={14} aria-hidden="true" className="shrink-0" /> {pluralize(Number(job.openings), "opening")}</li>}
                  </ul>
                  {(salary.min || salary.max) && (
                    <p className="mt-2 text-base font-bold text-foreground">{salaryLabel(salary.min, salary.max)}</p>
                  )}

                  {expanded && (
                    <div id={`job-${job._id}-details`} className="mt-3 space-y-3 border-t border-border pt-3 text-sm">
                      {job.description?.trim() && <p className="whitespace-pre-line break-words leading-6 text-foreground">{job.description}</p>}
                      {facts.length > 0 && (
                        <dl className="space-y-1.5">
                          {facts.map(([label, value]) => (
                            <div key={label} className="flex gap-2">
                              <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
                              <dd className="min-w-0 break-words font-medium text-foreground">{value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {!job.description?.trim() && facts.length === 0 && (
                        <p className="text-muted-foreground">The employer has not shared more details.</p>
                      )}
                    </div>
                  )}

                  <div className="mt-auto pt-4">
                    {closed && (
                      <p id={`job-${job._id}-closed`} className="mb-2 text-sm text-muted-foreground">
                        {job.applyDisabledReason || "This job is not taking applications now."}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : job._id)}
                        aria-expanded={expanded}
                        aria-controls={expanded ? `job-${job._id}-details` : undefined}
                        aria-describedby={`job-${job._id}-title`}
                        className={secondaryButtonClass}
                      >
                        {expanded ? "Hide details" : "Details"}
                      </button>
                      {gated ? (
                        // Never a plain disabled button: it must explain and lead to the fix.
                        <button type="button" onClick={onCompleteProfile} aria-describedby={`job-${job._id}-title`} className={`${secondaryButtonClass} border-[#264a7f] dark:border-[#7da7df]`}>
                          Finish profile
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onApply(job)}
                          disabled={job.canApply === false || Boolean(applyingJobId)}
                          aria-busy={applying}
                          aria-describedby={closed ? `job-${job._id}-closed` : `job-${job._id}-title`}
                          className={primaryButtonClass}
                        >
                          {applying ? "Applying..." : applied ? "Applied" : closed ? "Closed" : "Apply"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {meta && shown.length === 0 && (
            <div className={cardClass}>
              {filtering ? (
                <EmptyState title={totalPages > 1 ? "No match on this page" : "No jobs match"}>
                  {totalPages > 1 ? "Search looks at one page at a time. Clear the filters or try the next page." : "Clear the filters to see all jobs."}
                </EmptyState>
              ) : (
                <EmptyState title="No new jobs right now">New jobs show here as soon as employers post them.</EmptyState>
              )}
            </div>
          )}

          {(totalPages > 1 || page > 1) && (
            <nav aria-label="Job pages" className="grid grid-cols-2 gap-2 sm:flex sm:justify-center">
              <button type="button" onClick={() => onPage(page - 1)} disabled={pageLoading || page <= 1} className={secondaryButtonClass}>
                Previous page
              </button>
              <button type="button" onClick={() => onPage(page + 1)} disabled={pageLoading || page >= totalPages} aria-busy={pageLoading} className={secondaryButtonClass}>
                {pageLoading && <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
                Next page
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
};

export default CandidateJobsTab;
