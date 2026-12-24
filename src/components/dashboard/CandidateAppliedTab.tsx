"use client";

import { ChevronDown, MessageSquare } from "lucide-react";

import { Link } from "@/compat/router";
import { cardClass, EmptyState, linkButtonClass, ListSkeleton, primaryButtonClass, StatusChip } from "@/components/dashboard/ui";
import {
  applicationStep,
  applicationTitle,
  formatDay,
  formatInterviewTime,
  safeHref,
  type CandidateApplication,
  type InterviewDetails,
} from "@/lib/candidateNextStep";
import { jobPath, PLACEHOLDER_LOCATION } from "@/lib/jobs";

const INTERVIEW_MODES: Record<NonNullable<InterviewDetails["mode"]>, string> = {
  onsite: "At the workplace",
  "google-meet": "Google Meet",
  phone: "Phone call",
  video: "Video call",
  zoom: "Zoom",
  other: "Other",
};

const ExternalLink = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={linkButtonClass}>{children}</a>
);

const Interview = ({ application }: { application: CandidateApplication }) => {
  const details = application.interviewDetails ?? {};
  const meeting = safeHref(details.meetingLink);
  const map = safeHref(details.googleMapsUrl);
  const rows = [
    ["When", formatInterviewTime(application)],
    ["How", details.mode ? INTERVIEW_MODES[details.mode] : ""],
    ["Place", details.locationText],
    // A link that is not a web address is still useful as text.
    ["Meeting link", meeting ? "" : details.meetingLink],
    ["Contact", [details.contactPerson, details.contactPhone, details.contactEmail].filter(Boolean).join(", ")],
    ["Bring", details.documentsRequired],
    ["Reporting", details.reportingNotes],
    ["Notes", [details.notes, details.additionalInstructions].filter(Boolean).join("\n")],
  ].filter(([, value]) => value);
  if (!rows.length && !meeting && !map) return null;

  return (
    <div>
      <h4 className="text-sm font-semibold text-foreground">Interview</h4>
      <dl className="mt-1.5 space-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 whitespace-pre-line break-words font-medium text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-x-5">
        {meeting && <ExternalLink href={meeting}>Join the meeting</ExternalLink>}
        {map && <ExternalLink href={map}>Open the map</ExternalLink>}
      </div>
    </div>
  );
};

type Props = {
  applications: CandidateApplication[];
  loading: boolean;
  failed: boolean;
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  onMessage: (applicationId: string) => void;
  onBrowseJobs: () => void;
};

const CandidateAppliedTab = ({ applications, loading, failed, expandedId, onExpand, onMessage, onBrowseJobs }: Props) => {
  if (loading) return <ListSkeleton label="Loading your applications" />;
  // The page's own error message and Retry are above; "none yet" would be wrong here.
  if (failed && !applications.length) return null;
  if (!applications.length) {
    return (
      <div className={`${cardClass} mx-auto w-full max-w-3xl`}>
        <EmptyState
          title="You have not applied yet"
          action={<button type="button" onClick={onBrowseJobs} className={primaryButtonClass}>Find jobs</button>}
        >
          Each job you apply for shows here with its status and your next step.
        </EmptyState>
      </div>
    );
  }

  const newestFirst = [...applications].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">
        {applications.length === 1 ? "1 application" : `${applications.length} applications, newest first`}
      </h2>
      <ul className="space-y-3">
        {newestFirst.map((application) => {
          const { _id: id, jobId: job } = application;
          const expanded = expandedId === id;
          const unread = application.unreadCandidateCount ?? 0;
          const company = application.sourceJobSnapshot?.companyName;
          const place = job?.jobLocation === PLACEHOLDER_LOCATION ? "" : job?.jobLocation;
          const type = /pending|not specified/i.test(job?.employmentType ?? "") ? "" : job?.employmentType;
          const history = [...(application.timeline ?? [])]
            .filter((item) => item.changedAt)
            .sort((a, b) => new Date(b.changedAt!).getTime() - new Date(a.changedAt!).getTime());

          return (
            <li key={id} className="overflow-hidden rounded-2xl border border-border bg-card">
              <h3>
                <button
                  type="button"
                  onClick={() => onExpand(expanded ? null : id)}
                  aria-expanded={expanded}
                  aria-controls={expanded ? `application-${id}` : undefined}
                  className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#264a7f] dark:focus-visible:outline-[#7da7df]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusChip status={application.status} />
                      {unread > 0 && (
                        <span className="rounded-full bg-[#264a7f] px-2.5 py-0.5 text-xs font-semibold text-white">
                          {unread} new {unread === 1 ? "message" : "messages"}
                        </span>
                      )}
                    </span>
                    <span className="mt-2 block break-words text-base font-bold leading-snug text-foreground">{applicationTitle(application)}</span>
                    <span className="mt-0.5 block text-sm font-normal text-muted-foreground">
                      {[company, place, `Applied ${formatDay(application.createdAt)}`].filter(Boolean).join(" · ")}
                    </span>
                    <span className="mt-2 block text-sm font-medium leading-6 text-foreground">{applicationStep(application)}</span>
                  </span>
                  <ChevronDown size={20} aria-hidden="true" className={`mt-0.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
                </button>
              </h3>

              {expanded && (
                <div id={`application-${id}`} className="space-y-4 border-t border-border p-4">
                  {application.status === "interview" && <Interview application={application} />}
                  {history.length > 0 && (
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">What happened so far</h4>
                      <ol className="mt-2 space-y-2">
                        {history.map((item, index) => (
                          <li key={index} className="flex items-start gap-3 text-sm">
                            <span className="w-14 shrink-0 pt-0.5 text-muted-foreground">{formatDay(item.changedAt!)}</span>
                            <span className="min-w-0">
                              <StatusChip status={item.status} />
                              {item.note && (
                                <span className="mt-1 block break-words text-muted-foreground">{item.note}</span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {type && <p className="text-sm text-muted-foreground">Job type: <span className="font-medium text-foreground">{type}</span></p>}
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
                    <button type="button" onClick={() => onMessage(id)} className={primaryButtonClass}>
                      <MessageSquare size={16} aria-hidden="true" /> Message employer
                    </button>
                    {job?._id && (
                      <Link to={jobPath({ id: job._id, title: applicationTitle(application), company: company ?? "" })} className={`${linkButtonClass} justify-center`}>
                        Read the job post
                      </Link>
                    )}
                  </div>
                  {job?._id && <p className="text-xs text-muted-foreground">The job post is removed when the employer closes the job.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default CandidateAppliedTab;
