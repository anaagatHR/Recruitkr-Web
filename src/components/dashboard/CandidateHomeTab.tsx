"use client";

import { ChevronRight, MessageSquare } from "lucide-react";

import { cardClass, EmptyState, linkButtonClass, secondaryButtonClass, StatusChip } from "@/components/dashboard/ui";
import {
  applicationStep,
  applicationTitle,
  formatDay,
  formatInterviewTime,
  homeStep,
  type CandidateApplication,
} from "@/lib/candidateNextStep";
import type { CompletionResult } from "@/lib/profileCompletion";
import { RESUME_AUTOFILL_ON } from "@/lib/resumeAutofill";

const RECENT_LIMIT = 6;

type Props = {
  firstName: string;
  recruitkrId?: string;
  completion?: (CompletionResult & { gateEnabled: boolean }) | null;
  hasUploadedResume: boolean;
  /** False until the saved resume and applications are known, so the step never flips after a moment. */
  ready: boolean;
  applications: CandidateApplication[];
  stats?: { applicationsSent: number; interviewCalls: number; offersReceived: number };
  preferences: { preferredRole?: string; preferredLocation?: string; workModes?: string[] };
  onSelectField: (key: string) => void;
  onOpenProfile: () => void;
  onBrowseJobs: () => void;
  onOpenApplications: (applicationId?: string) => void;
  onOpenChat: () => void;
};

const CandidateHomeTab = ({
  firstName, recruitkrId, completion, hasUploadedResume, ready, applications, stats, preferences,
  onSelectField, onOpenProfile, onBrowseJobs, onOpenApplications, onOpenChat,
}: Props) => {
  const step = homeStep({ completion, hasUploadedResume, applications });
  const next = (() => {
    switch (step.kind) {
      case "interview":
        return {
          title: `Get ready for your ${applicationTitle(step.application)} interview`,
          text: `${formatInterviewTime(step.application)}. See the place, link and papers to bring.`,
          action: "See interview details",
          onClick: () => onOpenApplications(step.application._id),
        };
      case "resume":
        return {
          title: "Upload your resume",
          text: RESUME_AUTOFILL_ON
            ? "You need it to apply for any job. We can also read it to fill in your profile."
            : "You need it to apply for any job.",
          action: "Upload resume",
          onClick: () => onSelectField("resume"),
        };
      case "field":
        return {
          title: `Add this to your profile: ${step.field.label.toLowerCase()}`,
          text: step.left === 1 ? "It is the last required item before you can apply." : `${step.left} required items are left before you can apply.`,
          action: "Add it now",
          onClick: () => onSelectField(step.field.key),
        };
      case "score":
        return {
          title: `Add ${step.needed}% more to your profile`,
          text: "All required items are done. One or two extras, like a photo, will let you apply.",
          action: "Choose what to add",
          onClick: onOpenProfile,
        };
      default:
        return {
          title: preferences.preferredRole ? `Find ${preferences.preferredRole} jobs` : "Find a job that fits you",
          text: "Your resume is ready. Pick a job and apply.",
          action: "See best matches",
          onClick: onBrowseJobs,
        };
    }
  })();

  const lookingFor = [preferences.preferredRole, preferences.preferredLocation, preferences.workModes?.join(" or ")].filter(Boolean);
  const unread = applications.reduce((sum, application) => sum + (application.unreadCandidateCount ?? 0), 0);
  const counts = [
    { label: "Applied", value: stats?.applicationsSent ?? 0 },
    { label: "Interviews", value: stats?.interviewCalls ?? 0 },
    { label: "Offers", value: stats?.offersReceived ?? 0 },
  ];

  const updates = applications
    .flatMap((application) =>
      (application.timeline?.length
        ? application.timeline
        : // Not statusNote: the API falls back to the candidate's own application note there.
          [{ status: application.status, note: "", changedAt: undefined }]
      ).map((item, index) => ({
        id: `${application._id}-${index}`,
        application,
        status: item.status,
        note: item.note || (item.status === application.status ? applicationStep(application) : ""),
        changedAt: item.changedAt || application.statusUpdatedAt || application.createdAt,
      })),
    )
    .sort((a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime())
    .slice(0, RECENT_LIMIT);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-5">
      <section aria-labelledby="home-next" className="rounded-2xl bg-[#16305a] p-5 text-white sm:p-7">
        <p className="text-sm text-white/80">{firstName ? `Hi ${firstName}, here is your next step` : "Here is your next step"}</p>
        {ready ? (
          <>
            <h2 id="home-next" className="mt-1.5 max-w-2xl break-words font-heading text-2xl font-bold text-white sm:text-3xl">
              {next.title}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-white/85 sm:text-base">{next.text}</p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={next.onClick}
                // Not bg-white: the dashboard's dark theme turns that class dark.
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#ffffff] px-5 py-2.5 text-base font-semibold text-[#16305a] transition hover:bg-[#e8eef7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {next.action}
              </button>
              {step.kind !== "jobs" && (
                <button
                  type="button"
                  onClick={onBrowseJobs}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/40 px-5 py-2.5 text-base font-semibold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Look at jobs
                </button>
              )}
            </div>
          </>
        ) : (
          <div id="home-next" role="status" aria-label="Loading your next step" className="mt-3 h-32 rounded-xl bg-white/10" />
        )}
        {completion && (
          <button
            type="button"
            onClick={onOpenProfile}
            className="mt-4 flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/20 pt-3 text-left text-sm text-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <span>
              Profile <strong className="text-white">{completion.score}%</strong>
              {completion.gateEnabled &&
                (completion.canApply
                  ? ", ready to apply"
                  : completion.score >= completion.threshold
                    ? ", required items still missing"
                    : `, ${completion.threshold}% needed to apply`)}
            </span>
            <span aria-hidden="true" className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-white/25">
              <span className="block h-full rounded-full bg-[#8fd06c]" style={{ width: `${completion.score}%` }} />
            </span>
          </button>
        )}
      </section>

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section aria-labelledby="home-activity" className={cardClass}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-activity" className="text-lg font-bold text-foreground">Your applications</h2>
            {applications.length > 0 && (
              <button type="button" onClick={() => onOpenApplications()} className={linkButtonClass}>
                See all
              </button>
            )}
          </div>
          {!ready ? null : applications.length === 0 ? (
            <EmptyState title="You have not applied yet">After you apply, every update from the employer shows here.</EmptyState>
          ) : (
            <>
              <dl className="mt-2 grid grid-cols-3 divide-x divide-border border-y border-border py-3 text-center">
                {counts.map((count) => (
                  <div key={count.label} className="flex flex-col-reverse">
                    <dt className="text-xs text-muted-foreground">{count.label}</dt>
                    <dd className="text-2xl font-bold tabular-nums text-foreground">{count.value}</dd>
                  </div>
                ))}
              </dl>
              <h3 className="mt-4 text-sm font-semibold text-muted-foreground">Latest updates</h3>
              <ul className="mt-1 divide-y divide-border">
                {updates.map((update) => (
                  <li key={update.id}>
                    <button
                      type="button"
                      onClick={() => onOpenApplications(update.application._id)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-lg py-3 text-left transition hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#264a7f] dark:focus-visible:outline-[#7da7df]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <StatusChip status={update.status} />
                          <span className="text-xs text-muted-foreground">{formatDay(update.changedAt)}</span>
                        </span>
                        <span className="mt-1 block truncate text-sm font-semibold text-foreground">{applicationTitle(update.application)}</span>
                        {update.note && <span className="line-clamp-2 text-sm text-muted-foreground">{update.note}</span>}
                      </span>
                      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <div className="space-y-4 sm:space-y-5">
          <section aria-labelledby="home-chat" className={cardClass}>
            <h2 id="home-chat" className="text-lg font-bold text-foreground">Chat with employers</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {unread > 0 ? `You have ${unread} unread ${unread === 1 ? "message" : "messages"}.` : "Questions about a job? Ask in chat after you apply."}
            </p>
            <button type="button" onClick={onOpenChat} className={`${secondaryButtonClass} mt-3 w-full`}>
              <MessageSquare size={16} aria-hidden="true" /> Open my chat
            </button>
          </section>

          <section aria-labelledby="home-looking" className={cardClass}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="home-looking" className="text-lg font-bold text-foreground">Job you want</h2>
              <button type="button" onClick={() => onSelectField("preferredRole")} className={linkButtonClass}>
                {lookingFor.length ? "Change" : "Add"}
                <span className="sr-only"> the job you want</span>
              </button>
            </div>
            <p className="text-sm text-muted-foreground">{lookingFor.length ? lookingFor.join(", ") : "Not added yet"}</p>
          </section>

          {recruitkrId && (
            <p className="px-1 text-sm text-muted-foreground">
              Candidate ID <span className="font-mono text-foreground">{recruitkrId}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default CandidateHomeTab;
