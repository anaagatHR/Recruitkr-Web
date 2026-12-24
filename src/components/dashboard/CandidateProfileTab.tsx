"use client";

import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Check, CheckCircle2, ChevronDown, FileText, Loader2, Upload } from "lucide-react";

import CandidateVideos from "@/components/CandidateVideos";
import {
  cardClass,
  Choice,
  EXPERIENCE_CHOICES,
  FilePicker,
  inputClass,
  linkButtonClass,
  primaryButtonClass,
  secondaryButtonClass,
  WORK_MODES,
} from "@/components/dashboard/ui";
import type { CompletionField, CompletionResult } from "@/lib/profileCompletion";
import { isFromResume, RESUME_AUTOFILL_ON, type AutofillKey, type FilledValues, type JobEntry, type ProfileForm } from "@/lib/resumeAutofill";
import { uploadRules } from "@/lib/uploadFile";
import { cn } from "@/lib/utils";

export type ResumeRead = { status: "idle" | "reading" | "done" | "error"; message?: string };

type Certificate = { id: string; title?: string; fileName: string; url?: string; mimeType: string; size: number; createdAt: string };

export type CandidateProfileTabProps = {
  form: ProfileForm;
  setForm: Dispatch<SetStateAction<ProfileForm>>;
  /** Grows each time the form is loaded, saved or filled from a resume. */
  formVersion: number;
  completion: CompletionResult | null;
  filled: FilledValues;
  dirty: boolean;
  saving: boolean;
  saveError: string;
  conflict: boolean;
  notice: string;
  onSave: () => void;
  onReload: () => void;
  resumeFile: File | null;
  uploadedResumeName: string | null;
  hasSavedResume: boolean;
  resumeRead: ResumeRead;
  onPickResume: (file: File) => void;
  onClearResume: () => void;
  onDownload: () => void;
  downloading: boolean;
  photoUrl: string | null;
  photoLoading: boolean;
  onPickPhoto: (file: File) => void;
  onRemovePhoto: () => void;
  certificates: Certificate[];
  certificateUploading: boolean;
  onPickCertificate: (file: File) => void;
  onDownloadCertificate: (certificate: Certificate) => void;
  onDeleteCertificate: (id: string) => void;
  onVideosChanged: () => void;
  onSelectField: (key: string) => void;
  onBrowseJobs: () => void;
};

// Fewest taps first; the resume has its own card above.
const NEEDED_ORDER = [
  "workModes", "experienceStatus", "experienceDetail", "preferredLocation", "preferredRole", "skills", "qualification", "fullName", "phone",
];
const DETAILS_ORDER = [
  "fullName", "phone", "qualification", "skills", "preferredRole", "preferredLocation", "experienceStatus", "experienceDetail", "workModes",
];
const WIDE_FIELDS = new Set(["experienceStatus", "experienceDetail", "workModes"]);
const EMPTY_JOB: JobEntry = { company: "", role: "", startDate: "", endDate: "", current: false };

const fileLimit = (bytes: number) => (bytes >= 1024 * 1024 ? `${Math.round(bytes / (1024 * 1024))}MB` : `${Math.round(bytes / 1024)}KB`);

const ResumeMark = () => (
  <span className="inline-flex items-center gap-1 rounded-full bg-[#264a7f]/10 px-2 py-0.5 text-xs font-semibold text-[#264a7f] dark:bg-[#7da7df]/15 dark:text-[#7da7df]">
    <FileText size={12} aria-hidden="true" /> From resume
  </span>
);

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  fromResume?: boolean;
  hint?: ReactNode;
  required?: boolean;
} & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "name" | "placeholder" | "maxLength" | "minLength" | "autoComplete" | "inputMode" | "type" | "pattern" | "min" | "disabled"
>;

const TextField = ({ id, label, value, onChange, fromResume, hint, required, ...input }: TextFieldProps) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
      {label} {fromResume && <ResumeMark />}
    </label>
    <input
      {...input}
      id={id}
      aria-required={required || undefined}
      aria-describedby={hint ? `${id}-hint` : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${inputClass} disabled:opacity-60`}
    />
    {hint ? <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p> : null}
  </div>
);

type ExtraProps = { title: string; fields?: CompletionField[]; fromResume?: boolean; children: ReactNode };

/** A collapsed optional section. focusProfileField opens it when a link points inside. */
const Extra = ({ title, fields = [], fromResume, children }: ExtraProps) => {
  const gain = fields.reduce((sum, field) => sum + field.weight - field.points, 0);
  return (
    <details className="group border-t border-border">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-lg py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#264a7f] dark:focus-visible:outline-[#7da7df] [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
          {title} {fromResume && <ResumeMark />}
        </span>
        <span className="shrink-0 text-sm font-semibold">
          {!fields.length ? (
            <span className="font-normal text-muted-foreground">No points</span>
          ) : gain ? (
            <span className="text-[#264a7f] dark:text-[#7da7df]">+{gain}%</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400">
              <Check size={16} aria-hidden="true" /> Added
            </span>
          )}
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted-foreground transition group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-4 pb-5 pt-1">{children}</div>
    </details>
  );
};

const CandidateProfileTab = (props: CandidateProfileTabProps) => {
  const { form, setForm, formVersion, completion, filled, resumeFile, uploadedResumeName, resumeRead, dirty, saving } = props;
  const byKey = (key: string) => completion?.fields.find((field) => field.key === key);
  const isMissing = (key: string) => Boolean(completion) && !byKey(key)?.satisfied;

  // Which fields sit under "Still needed". Fixed between loads and saves, so a field does
  // not jump away (and drop the keyboard) the moment it has enough in it.
  const [needed, setNeeded] = useState<string[]>(() => NEEDED_ORDER.filter(isMissing));
  const loaded = Boolean(completion);
  useEffect(() => {
    const active = document.activeElement?.closest<HTMLElement>("[data-field]")?.dataset.field;
    setNeeded((prev) => NEEDED_ORDER.filter((key) => (key === active ? prev.includes(key) : isMissing(key))));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately not on every keystroke, see above
  }, [formVersion, loaded]);

  if (!completion) {
    return <p role="status" className="text-sm text-muted-foreground">Loading your profile…</p>;
  }

  const { score, threshold, canApply, fields } = completion;
  const experienced = form.experienceStatus === "experienced";
  const set = (patch: Partial<ProfileForm>) => setForm((prev) => ({ ...prev, ...patch }));
  const setPreference = (patch: Partial<ProfileForm["preferences"]>) =>
    setForm((prev) => ({ ...prev, preferences: { ...prev.preferences, ...patch } }));
  const setRow = <K extends "experience" | "projects" | "certifications">(key: K, index: number, patch: Partial<ProfileForm[K][number]>) =>
    setForm((prev) => ({ ...prev, [key]: prev[key].map((row, i) => (i === index ? { ...row, ...patch } : row)) }));
  const removeRow = (key: "experience" | "projects" | "certifications", index: number) =>
    setForm((prev) => ({ ...prev, [key]: (prev[key] as unknown[]).filter((_, i) => i !== index) }));
  const fromResume = (key: AutofillKey) => isFromResume(form, key, filled);
  const filledCount = (Object.keys(filled) as AutofillKey[]).filter(fromResume).length;

  // Work history only exists as a question once someone says they have worked.
  const shown = (key: string) => key !== "experienceDetail" || experienced;
  const missingRequired = fields.filter((field) => field.required && !field.satisfied && shown(field.key));
  const neededShown = needed.filter(shown);
  const details = DETAILS_ORDER.filter((key) => !needed.includes(key) && shown(key));
  const scoreWithRequired = fields.reduce((sum, field) => sum + (field.required ? field.weight : field.points), 0);
  const gap = threshold - score;
  const boosts = fields
    .filter((field) => !field.required && field.points < field.weight)
    .sort((a, b) => b.weight - b.points - (a.weight - a.points));
  const reading = resumeRead.status === "reading";
  const hasResume = Boolean(resumeFile || uploadedResumeName);

  const required: Record<string, ReactNode> = {
    fullName: (
      <TextField
        id="cp-full-name" name="fullName" label="Full name" required autoComplete="name" minLength={2} maxLength={120}
        value={form.fullName} onChange={(fullName) => set({ fullName })} fromResume={fromResume("fullName")}
        placeholder="e.g. Priya Sharma" hint="First and last name"
      />
    ),
    phone: (
      <div className="space-y-1.5">
        <label htmlFor="cp-phone" className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
          Mobile number {fromResume("phone") && <ResumeMark />}
        </label>
        <div className="flex">
          <span className="inline-flex items-center rounded-l-lg border border-r-0 border-border bg-muted px-3 text-sm text-muted-foreground">+91</span>
          <input
            id="cp-phone" name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national"
            aria-required="true" aria-describedby="cp-phone-hint" pattern="[6-9][0-9]{9}" maxLength={10}
            value={form.phone}
            onChange={(event) => set({ phone: event.target.value.replace(/\D/g, "").slice(0, 10) })}
            className={cn(inputClass, "rounded-l-none")}
            placeholder="9876543210"
          />
        </div>
        <p id="cp-phone-hint" className="text-xs text-muted-foreground">10-digit Indian mobile. Shared with employers you apply to.</p>
      </div>
    ),
    qualification: (
      <TextField
        id="cp-qualification" name="highestQualification" label="Highest qualification" required
        value={form.highestQualification} onChange={(highestQualification) => set({ highestQualification })}
        fromResume={fromResume("highestQualification")} placeholder="e.g. 12th / B.Com / Diploma"
      />
    ),
    skills: (
      <TextField
        id="cp-skills" name="skills" label="Skills" required
        value={form.skillsText} onChange={(skillsText) => set({ skillsText })} fromResume={fromResume("skillsText")}
        placeholder="e.g. Excel, Tally, Billing" hint="Put a comma between skills. At least 3; 5 or more gives the full score."
      />
    ),
    preferredRole: (
      <TextField
        id="cp-preferred-role" name="preferredRole" label="Job you want" required
        value={form.preferences.preferredRole} onChange={(preferredRole) => setPreference({ preferredRole })}
        fromResume={fromResume("preferredRole")} placeholder="e.g. Sales Executive"
      />
    ),
    preferredLocation: (
      <div>
        <TextField
          id="cp-preferred-location" name="preferredLocation" label="Where you want to work" required
          value={form.preferences.preferredLocation} onChange={(preferredLocation) => setPreference({ preferredLocation })}
          placeholder="e.g. Delhi / Bengaluru"
        />
        {form.city.trim().length >= 2 && !form.preferences.preferredLocation.trim() && (
          <button type="button" className={`${secondaryButtonClass} mt-2`} onClick={() => setPreference({ preferredLocation: form.city.trim() })}>
            Use my city: {form.city.trim()}
          </button>
        )}
      </div>
    ),
    workModes: (
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-foreground">
          How do you want to work? <span className="font-normal text-muted-foreground">Pick one or more<span className="sr-only"> (required)</span></span>
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {WORK_MODES.map(({ value, hint }) => {
            const { workModes } = form.preferences;
            const checked = workModes.includes(value);
            return (
              <Choice
                key={value} id={`cp-workmode-${value}`} type="checkbox" name="workModes" value={value} label={value} hint={hint} checked={checked}
                onChange={() => setPreference({ workModes: checked ? workModes.filter((mode) => mode !== value) : [...workModes, value] })}
              />
            );
          })}
        </div>
      </fieldset>
    ),
    experienceStatus: (
      <fieldset>
        <legend className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
          Have you worked before?<span className="sr-only"> (required)</span> {fromResume("experienceStatus") && <ResumeMark />}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {EXPERIENCE_CHOICES.map(({ value, label, hint }) => (
            <Choice
              key={value} id={`cp-experience-${value}`} type="radio" name="experienceStatus" value={value} label={label} hint={hint}
              checked={form.experienceStatus === value}
              onChange={() =>
                set({
                  experienceStatus: value,
                  // Open the first job straight away instead of asking for another tap.
                  ...(value === "experienced" && !form.experience.length ? { experience: [EMPTY_JOB] } : {}),
                })
              }
            />
          ))}
        </div>
        {!form.experienceStatus && fromResume("experience") && (
          <p className="mt-2 text-xs text-muted-foreground">Your resume lists work. Choose Experienced to check it.</p>
        )}
      </fieldset>
    ),
    experienceDetail: (
      <fieldset className="space-y-3">
        <legend className="mb-1 flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
          Your jobs {fromResume("experience") && <ResumeMark />}
        </legend>
        <p className="text-xs text-muted-foreground">At least one job with company, role and start month.</p>
        {form.experience.map((job, index) => {
          const fieldId = (key: string) => `cp-exp-${index}-${key}`;
          const update = (patch: Partial<JobEntry>) => setRow("experience", index, patch);
          // A resume often gives only the year, which leaves the month blank.
          const startMissing = Boolean(job.company || job.role) && !job.startDate;
          return (
            <div key={index} className="grid grid-cols-1 gap-3 border-l-2 border-border pl-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <p className="text-sm font-semibold text-foreground">Job {index + 1}</p>
                <button type="button" aria-label={`Remove job ${index + 1}`} className={`${linkButtonClass} px-2`} onClick={() => removeRow("experience", index)}>
                  Remove
                </button>
              </div>
              <TextField
                id={fieldId("company")} name={`experience.${index}.company`} label="Company" autoComplete="organization" maxLength={150}
                value={job.company} onChange={(company) => update({ company })} placeholder="Company name"
              />
              <TextField
                id={fieldId("role")} name={`experience.${index}.role`} label="Role" autoComplete="organization-title" maxLength={100}
                value={job.role} onChange={(role) => update({ role })} placeholder="e.g. Sales Executive"
              />
              {/* pattern and placeholder: some browsers show type=month as a plain text box. */}
              <TextField
                id={fieldId("start")} name={`experience.${index}.startDate`} label="Start month" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])"
                value={job.startDate} onChange={(startDate) => update({ startDate })} placeholder="YYYY-MM"
                hint={startMissing ? <span className="font-semibold text-amber-800 dark:text-amber-300">Add the month you started</span> : undefined}
              />
              <TextField
                id={fieldId("end")} name={`experience.${index}.endDate`} label="End month" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])"
                min={job.startDate || undefined} disabled={job.current}
                value={job.current ? "" : job.endDate} onChange={(endDate) => update({ endDate })} placeholder="YYYY-MM"
              />
              <label htmlFor={fieldId("current")} className="flex min-h-11 items-center gap-3 text-sm text-foreground sm:col-span-2">
                <input
                  id={fieldId("current")} name={`experience.${index}.current`} type="checkbox" className="h-5 w-5 accent-[#264a7f]"
                  checked={job.current} onChange={(event) => update({ current: event.target.checked, endDate: "" })}
                />
                I work here now
              </label>
            </div>
          );
        })}
        <button id="cp-add-job" type="button" className={secondaryButtonClass} onClick={() => setForm((prev) => ({ ...prev, experience: [...prev.experience, EMPTY_JOB] }))}>
          Add {form.experience.length ? "another" : "a"} job
        </button>
        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
          <TextField
            id="cp-total-experience" name="totalExperience" label="Total experience (optional)" value={form.experienceDetails.totalExperience}
            onChange={(totalExperience) => setForm((prev) => ({ ...prev, experienceDetails: { ...prev.experienceDetails, totalExperience } }))}
            placeholder="e.g. 2 years"
          />
          <TextField
            id="cp-industry" name="industry" label="Industry you worked in (optional)" value={form.experienceDetails.industry}
            onChange={(industry) => setForm((prev) => ({ ...prev, experienceDetails: { ...prev.experienceDetails, industry } }))}
            placeholder="e.g. Retail"
          />
        </div>
      </fieldset>
    ),
  };
  const renderRequired = (key: string) => (
    <div key={key} data-field={key} className={WIDE_FIELDS.has(key) ? "sm:col-span-2" : undefined}>{required[key]}</div>
  );
  const pointsFor = (key: string) => [byKey(key)].filter(Boolean);

  return (
    <form
      aria-label="Your profile"
      // Room for the save bar when the browser scrolls to a focused field.
      className="mx-auto w-full max-w-4xl space-y-4 [&_:is(input,textarea,button,summary)]:scroll-mb-28 [&_:is(input,textarea,button,summary)]:scroll-mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave();
      }}
    >
      <section aria-labelledby="cp-resume-heading" className={cardClass}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-2xl font-bold tabular-nums text-foreground">{score}%</p>
          <p className="text-sm font-medium text-muted-foreground">{threshold}% to apply</p>
        </div>
        <div className="relative mt-2 h-2.5 rounded-full bg-slate-200 dark:bg-muted" aria-hidden="true">
          <div className={cn("h-full rounded-full transition-[width] motion-reduce:transition-none", canApply ? "bg-[#15803d]" : "bg-[#264a7f] dark:bg-[#7da7df]")} style={{ width: `${score}%` }} />
          <span className="absolute -top-1 h-[18px] w-0.5 bg-foreground" style={{ left: `${threshold}%` }} />
        </div>
        <p role="status" className={cn("mt-2 text-sm", canApply ? "font-semibold text-green-700 dark:text-green-400" : "text-foreground")}>
          <span className="sr-only">Profile {score}% complete. </span>
          {canApply
            ? dirty
              ? "That is enough to apply. Save to finish."
              : "You can apply to jobs."
            : missingRequired.length
              ? `${missingRequired.length} required ${missingRequired.length === 1 ? "item" : "items"} left`
              : `All required items are done. ${gap}% more to apply.`}
        </p>
        {canApply && !dirty && (
          <button type="button" onClick={props.onBrowseJobs} className={`${secondaryButtonClass} mt-3`}>Browse jobs</button>
        )}

        <div className="mt-5 border-t border-border pt-5">
          <h3 id="cp-resume-heading" className="text-lg font-bold">{hasResume ? "Your resume" : "Upload your resume"}</h3>
          {hasResume ? (
            <p className="mt-2 flex items-center gap-2 text-sm font-medium text-foreground">
              <FileText size={18} className="shrink-0 text-[#264a7f] dark:text-[#7da7df]" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{resumeFile?.name || uploadedResumeName}</span>
              {resumeFile && <span className="shrink-0 text-xs font-semibold text-amber-800 dark:text-amber-300">Not saved yet</span>}
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              {RESUME_AUTOFILL_ON ? "Start here. We fill in the form from it, then you check and save." : "Start here. You need it to apply for any job."}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <FilePicker
              id="cp-resume-file"
              accept=".pdf,application/pdf"
              describedBy="cp-resume-file-hint"
              disabled={saving || reading}
              onPick={props.onPickResume}
              className={hasResume ? secondaryButtonClass : cn(primaryButtonClass, "min-h-14 w-full text-base sm:w-auto sm:px-8")}
              label={
                reading ? (
                  <><Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Reading your resume…</>
                ) : (
                  <><Upload size={18} aria-hidden="true" /> {hasResume ? "Choose another PDF" : "Choose resume PDF"}</>
                )
              }
            />
            {uploadedResumeName && !resumeFile && (
              <button type="button" onClick={props.onDownload} disabled={props.downloading} className={secondaryButtonClass}>
                {props.downloading ? "Opening…" : "View resume"}
              </button>
            )}
            {resumeFile && (
              <button type="button" onClick={props.onClearResume} disabled={saving || reading} className={secondaryButtonClass}>
                {uploadedResumeName ? "Keep my current resume" : "Remove this PDF"}
              </button>
            )}
          </div>
          <p id="cp-resume-file-hint" className="mt-3 text-xs text-muted-foreground">
            PDF, up to {fileLimit(uploadRules.resumeMaxBytes)}.{" "}
            {RESUME_AUTOFILL_ON
              ? "AI reads your resume to fill in the form, so please check the details before you save."
              : "Press Save after choosing it."}
          </p>
          <div role="status" className="text-sm text-foreground">
            {reading && <p className="mt-3">This can take up to half a minute. You can keep filling in the form.</p>}
            {resumeRead.status === "done" && (
              <p className="mt-3 rounded-lg bg-[#264a7f]/10 px-3 py-2 dark:bg-[#7da7df]/15">
                {resumeRead.message ||
                  `Filled ${filledCount} ${filledCount === 1 ? "part" : "parts"} of the form. Check everything marked “From resume”, then save.`}
              </p>
            )}
          </div>
          {resumeRead.status === "error" && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">{resumeRead.message}</p>
          )}
        </div>
      </section>

      {neededShown.length > 0 && (
        <section aria-labelledby="cp-needed-heading" className={cardClass}>
          <h3 id="cp-needed-heading" className="text-lg font-bold">Still needed to apply</h3>
          <div className="mt-4 space-y-6">{neededShown.map(renderRequired)}</div>
          {missingRequired.length > 0 && scoreWithRequired < threshold && (
            <p className="mt-5 text-sm text-muted-foreground">
              The required items take you to {scoreWithRequired}%. Add {threshold - scoreWithRequired}% or more from the optional extras to reach {threshold}%.
            </p>
          )}
        </section>
      )}

      {missingRequired.length === 0 && gap > 0 && (
        <section aria-labelledby="cp-boost-heading" className={cardClass}>
          <h3 id="cp-boost-heading" className="text-lg font-bold">Add {gap}% more to apply</h3>
          <ul className="mt-2 divide-y divide-border">
            {boosts.map((field) => (
              <li key={field.key}>
                <button type="button" onClick={() => props.onSelectField(field.key)} className={`${linkButtonClass} w-full justify-between`}>
                  <span>{field.label}</span> <span>+{field.weight - field.points}%</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {details.length > 0 && (
        <section aria-labelledby="cp-details-heading" className={cardClass}>
          <h3 id="cp-details-heading" className="text-lg font-bold">{filledCount ? "Check your details" : "Your details"}</h3>
          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">{details.map(renderRequired)}</div>
        </section>
      )}

      <section aria-labelledby="cp-extras-heading" className={cardClass}>
        <h3 id="cp-extras-heading" className="text-lg font-bold">Optional extras</h3>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">Add what you have. Each one shows what it adds to your score.</p>

        <Extra title="About you" fields={pointsFor("summary")} fromResume={fromResume("summary")}>
          <div className="space-y-1.5">
            <label htmlFor="cp-summary" className="text-sm font-medium text-foreground">Short summary</label>
            <textarea
              id="cp-summary" name="summary" maxLength={1200} rows={5} aria-describedby="cp-summary-hint" value={form.summary}
              onChange={(event) => set({ summary: event.target.value })} className={inputClass}
              placeholder="What you have studied or done, what you are good at, and the work you want"
            />
            <p id="cp-summary-hint" className="text-xs text-muted-foreground">
              3 to 4 sentences. 120 characters gives half the points, 240 gives all. Now {form.summary.trim().length}.
            </p>
          </div>
        </Extra>

        <Extra title="Projects" fields={pointsFor("projects")} fromResume={fromResume("projects")}>
          <p className="text-xs text-muted-foreground">Counts once a project has a name and a description of 40 characters or more.</p>
          {form.projects.map((project, index) => (
            <div key={index} className="space-y-3 border-l-2 border-border pl-3">
              <TextField
                id={`cp-project-${index}-name`} name={`projects.${index}.name`} label={`Project ${index + 1} name`} maxLength={120}
                value={project.name} onChange={(name) => setRow("projects", index, { name })} placeholder="Project name"
              />
              <div className="space-y-1.5">
                <label htmlFor={`cp-project-${index}-description`} className="text-sm font-medium text-foreground">
                  What you did<span className="sr-only"> in project {index + 1}</span>
                </label>
                <textarea
                  id={`cp-project-${index}-description`} name={`projects.${index}.description`} maxLength={800} rows={3} value={project.description}
                  onChange={(event) => setRow("projects", index, { description: event.target.value })} className={inputClass}
                  placeholder="What you made, how, and what came of it"
                />
              </div>
              <button type="button" aria-label={`Remove project ${index + 1}`} className={linkButtonClass} onClick={() => removeRow("projects", index)}>Remove</button>
            </div>
          ))}
          <button
            id="cp-add-project" type="button" className={secondaryButtonClass}
            onClick={() => setForm((prev) => ({ ...prev, projects: [...prev.projects, { name: "", description: "" }] }))}
          >
            Add {form.projects.length ? "another" : "a"} project
          </button>
        </Extra>

        <Extra title="Certificates and courses" fields={pointsFor("certifications")} fromResume={fromResume("certifications")}>
          <div className="space-y-2">
            <FilePicker
              id="cp-certificate-file" accept="application/pdf,image/png,image/jpeg,image/webp" describedBy="cp-certificate-hint"
              disabled={props.certificateUploading} onPick={props.onPickCertificate} label={props.certificateUploading ? "Uploading…" : "Upload certificate"}
            />
            <p id="cp-certificate-hint" className="text-xs text-muted-foreground">PDF or image, up to 5MB. Saved as soon as you choose it.</p>
          </div>
          {props.certificates.length > 0 && (
            <ul className="divide-y divide-border">
              {props.certificates.map((certificate) => (
                <li key={certificate.id} className="py-2">
                  <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{certificate.title || certificate.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {(certificate.size / 1024).toFixed(0)} KB, added {new Date(certificate.createdAt).toLocaleDateString()}
                  </p>
                  <div className="flex gap-5">
                    <button type="button" className={linkButtonClass} onClick={() => props.onDownloadCertificate(certificate)}>Download</button>
                    <button type="button" className={linkButtonClass} onClick={() => props.onDeleteCertificate(certificate.id)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {form.certifications.map((certification, index) => (
            <div key={index} className="space-y-3 border-l-2 border-border pl-3">
              <TextField
                id={`cp-cert-${index}-name`} name={`certifications.${index}.name`} label={`Course ${index + 1} name`} maxLength={120}
                value={certification.name} onChange={(name) => setRow("certifications", index, { name })} placeholder="e.g. Tally Prime"
              />
              <TextField
                id={`cp-cert-${index}-institute`} name={`certifications.${index}.institute`} label="Institute (optional)" maxLength={160}
                value={certification.institute} onChange={(institute) => setRow("certifications", index, { institute })} placeholder="Where you did it"
              />
              <button type="button" aria-label={`Remove course ${index + 1}`} className={linkButtonClass} onClick={() => removeRow("certifications", index)}>Remove</button>
            </div>
          ))}
          <button
            type="button" className={secondaryButtonClass}
            onClick={() => setForm((prev) => ({ ...prev, certifications: [...prev.certifications, { name: "", institute: "" }] }))}
          >
            Add {form.certifications.length ? "another" : "a"} course by name
          </button>
        </Extra>

        <Extra title="Profile photo" fields={pointsFor("photo")}>
          {props.photoUrl && <img src={props.photoUrl} alt="Your profile" className="h-28 w-28 rounded-xl border border-border object-cover" />}
          <div className="flex flex-wrap gap-2">
            <FilePicker
              id="cp-photo-file" accept="image/png,image/jpeg,image/webp" describedBy="cp-photo-hint" disabled={props.photoLoading} onPick={props.onPickPhoto}
              label={props.photoLoading ? "Uploading…" : props.photoUrl ? "Change photo" : "Choose photo"}
            />
            {props.photoUrl && (
              <button type="button" onClick={props.onRemovePhoto} disabled={props.photoLoading} className={secondaryButtonClass}>Remove photo</button>
            )}
          </div>
          <p id="cp-photo-hint" className="text-xs text-muted-foreground">JPG, PNG or WEBP, up to {fileLimit(uploadRules.imageMaxBytes)}. Saved as soon as you choose it.</p>
        </Extra>

        <Extra title="Intro videos" fields={pointsFor("introVideo")}>
          <div id="cp-videos" tabIndex={-1}><CandidateVideos onChange={props.onVideosChanged} /></div>
        </Extra>

        <Extra title="Industry, city and college" fields={pointsFor("preferredIndustry")} fromResume={fromResume("city") || fromResume("college") || fromResume("preferredIndustry")}>
          <TextField
            id="cp-preferred-industry" name="preferredIndustry" label="Industry you want to work in" value={form.preferences.preferredIndustry}
            onChange={(preferredIndustry) => setPreference({ preferredIndustry })} fromResume={fromResume("preferredIndustry")} placeholder="e.g. Banking"
            hint="The points come from this one."
          />
          <TextField
            id="cp-city" name="city" label="City you live in" autoComplete="address-level2" maxLength={100}
            value={form.city} onChange={(city) => set({ city })} fromResume={fromResume("city")} placeholder="e.g. Jaipur"
          />
          <TextField
            id="cp-college" name="college" label="College or institute" autoComplete="organization" maxLength={160}
            value={form.college} onChange={(college) => set({ college })} fromResume={fromResume("college")} placeholder="e.g. University of Rajasthan"
          />
        </Extra>

        <Extra title="Links" fromResume={fromResume("linkedinUrl") || fromResume("portfolioUrl")}>
          <TextField
            id="cp-linkedin" name="linkedinUrl" label="LinkedIn" inputMode="url" autoComplete="url" value={form.linkedinUrl}
            onChange={(linkedinUrl) => set({ linkedinUrl })} fromResume={fromResume("linkedinUrl")} placeholder="linkedin.com/in/your-name"
          />
          <TextField
            id="cp-portfolio" name="portfolioUrl" label="Portfolio or website" inputMode="url" value={form.portfolioUrl}
            onChange={(portfolioUrl) => set({ portfolioUrl })} fromResume={fromResume("portfolioUrl")} placeholder="e.g. github.com/your-name"
          />
        </Extra>

        <Extra title="Referral">
          <TextField
            id="cp-referral" name="referral" label="Referral details" maxLength={200} value={form.referral}
            onChange={(referral) => set({ referral })} placeholder="e.g. who referred you"
          />
        </Extra>
      </section>

      {props.hasSavedResume && !uploadedResumeName && (
        <button type="button" onClick={props.onDownload} disabled={props.downloading} className={secondaryButtonClass}>
          {props.downloading ? "Preparing…" : "Download profile as PDF"}
        </button>
      )}

      {/* On phones it sits on top of the 73px tab bar (DashboardLayout). Like the tab bar it stays
          behind the keyboard, so it never covers the field being typed in. */}
      <div className="h-16 lg:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-[calc(73px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card px-4 py-3 shadow-[0_-4px_16px_rgba(16,24,40,0.08)] lg:sticky lg:bottom-0 lg:rounded-2xl lg:border">
        {props.saveError && (
          <div role="alert" className="mb-3 max-h-40 overflow-y-auto text-sm font-medium text-red-700 dark:text-red-300">
            <p>{props.saveError}</p>
            {props.conflict && (
              <button type="button" onClick={props.onReload} className={`${secondaryButtonClass} mt-2`}>Reload latest profile</button>
            )}
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
            {saving ? (
              "Saving your profile"
            ) : dirty ? (
              <><span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" /> Unsaved changes</>
            ) : (
              <><CheckCircle2 size={18} className="shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" /> {props.notice || "All changes saved"}</>
            )}
          </p>
          <button type="submit" disabled={saving} aria-busy={saving} className={cn(dirty ? primaryButtonClass : secondaryButtonClass, "min-w-28 shrink-0")}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </form>
  );
};

export default CandidateProfileTab;
