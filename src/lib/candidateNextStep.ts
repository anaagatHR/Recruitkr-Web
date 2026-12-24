import type { CompletionField, CompletionResult } from "@/lib/profileCompletion";

export type ApplicationStatus = "applied" | "under-review" | "screening" | "interview" | "offer" | "hired" | "rejected";

export type InterviewDetails = {
  scheduledAt?: string;
  timezone?: string;
  mode?: "onsite" | "google-meet" | "phone" | "video" | "zoom" | "other";
  locationText?: string;
  googleMapsUrl?: string;
  meetingLink?: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  reportingNotes?: string;
  documentsRequired?: string;
  additionalInstructions?: string;
};

export type CandidateApplication = {
  _id: string;
  status: ApplicationStatus;
  createdAt: string;
  appliedFor?: string;
  statusUpdatedAt?: string;
  unreadCandidateCount?: number;
  interviewDetails?: InterviewDetails;
  timeline?: Array<{
    status: ApplicationStatus;
    note?: string;
    changedByRole?: "candidate" | "client" | "system";
    changedAt?: string;
  }>;
  sourceJobSnapshot?: { companyName?: string };
  jobId?: {
    _id: string;
    jobTitle?: string;
    jobLocation?: string;
    employmentType?: string;
    sourceCollection?: string;
    sourceLabel?: string;
  };
};

export const APPLICATION_STATUS: Record<ApplicationStatus, { label: string; className: string }> = {
  applied: { label: "Applied", className: "bg-slate-100 text-slate-700 dark:bg-slate-700/50 dark:text-slate-200" },
  "under-review": { label: "Under review", className: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200" },
  screening: { label: "Shortlisted", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" },
  interview: { label: "Interview", className: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200" },
  offer: { label: "Offer", className: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200" },
  hired: { label: "Hired", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" },
  rejected: { label: "Not selected", className: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200" },
};

export const applicationTitle = (application: CandidateApplication) =>
  application.jobId?.jobTitle || application.appliedFor || "Job application";

const interviewTime = (application: CandidateApplication) => {
  const time = Date.parse(application.interviewDetails?.scheduledAt ?? "");
  return Number.isNaN(time) ? undefined : time;
};

export const formatDay = (value: string | number) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export const formatInterviewTime = (application: CandidateApplication) => {
  const time = interviewTime(application);
  return time === undefined
    ? ""
    : new Date(time).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

export const upcomingInterview = (applications: CandidateApplication[], now = new Date()) =>
  applications
    .filter((application) => application.status === "interview" && (interviewTime(application) ?? 0) > now.getTime())
    .sort((a, b) => interviewTime(a)! - interviewTime(b)!)[0];

const STEPS: Record<Exclude<ApplicationStatus, "interview">, string> = {
  applied: "Waiting for the employer to open it. You don't need to do anything now.",
  "under-review": "The employer has seen it. You don't need to do anything now.",
  screening: "You are shortlisted. Keep your phone on and check your chat.",
  offer: "Check the offer in your chat and reply to the employer.",
  hired: "You got this job. Ask the employer in chat about your joining date.",
  rejected: "This one is closed. Look for other jobs that fit you.",
};

/** What the candidate should do about one application, from its saved status only. */
export const applicationStep = (application: CandidateApplication, now = new Date()) => {
  if (application.status !== "interview") return STEPS[application.status] ?? "";
  const time = interviewTime(application);
  if (time === undefined) return "The interview date is not shared yet. Check your chat.";
  return time > now.getTime()
    ? `Be ready for your interview: ${formatInterviewTime(application)}.`
    : "The interview time has passed. Wait for the employer's update.";
};

export type HomeStep =
  | { kind: "interview"; application: CandidateApplication }
  | { kind: "resume" }
  | { kind: "field"; field: CompletionField; left: number }
  | { kind: "score"; needed: number }
  | { kind: "jobs" };

/** The one thing to do next. The gate's own numbers come from the server. */
export const homeStep = ({
  completion,
  hasUploadedResume,
  applications,
  now = new Date(),
}: {
  completion?: (CompletionResult & { gateEnabled: boolean }) | null;
  hasUploadedResume: boolean;
  applications: CandidateApplication[];
  now?: Date;
}): HomeStep => {
  const application = upcomingInterview(applications, now);
  if (application) return { kind: "interview", application };
  if (!hasUploadedResume) return { kind: "resume" };
  if (completion?.gateEnabled && !completion.canApply) {
    const missing = completion.fields.filter((field) => field.required && !field.satisfied);
    if (missing.length) return { kind: "field", field: missing[0], left: missing.length };
    return { kind: "score", needed: completion.threshold - completion.score };
  }
  return { kind: "jobs" };
};

/** Employers type these links: anything but a web address (e.g. "javascript:") is not made clickable. */
export const safeHref = (url?: string) => (/^https?:\/\//i.test(url?.trim() ?? "") ? url!.trim() : "");
