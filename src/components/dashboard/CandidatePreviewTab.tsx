"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Eye, Loader2, Pencil } from "lucide-react";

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

export type PreviewField =
  | "fullName"
  | "highestQualification"
  | "experienceStatus"
  | "preferredRole"
  | "preferredLocation"
  | "summary"
  | "linkedinUrl"
  | "portfolioUrl"
  | "workModes";

export type PreviewProfile = {
  fullName?: string;
  phone?: string;
  highestQualification?: string;
  experienceStatus?: "fresher" | "experienced";
  experience?: unknown[];
  experienceDetails?: { currentCompany?: string; designation?: string; totalExperience?: string; industry?: string };
  preferences?: { preferredRole?: string; preferredLocation?: string; preferredIndustry?: string; workModes?: string[] };
  summary?: string;
  skills?: string[];
  linkedinUrl?: string;
  portfolioUrl?: string;
  gender?: string;
  dateOfBirth?: string;
  address?: string;
  pincode?: string;
};

type Editing = {
  field: PreviewField;
  label: string;
  value: string | string[];
  maxLength?: number;
  /** The server keeps these once set; an empty value is refused. */
  required?: boolean;
};

type EditorProps = Editing & {
  losesJobs?: boolean;
  onCancel: () => void;
  onSave: (value: string | string[]) => Promise<string>;
};

const Editor = ({ field, label, value: saved, maxLength, required, losesJobs, onCancel, onSave }: EditorProps) => {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => formRef.current?.querySelector<HTMLElement>("input, textarea")?.focus(), []);
  const [value, setValue] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const text = typeof value === "string" ? value : "";
  const isChoice = field === "experienceStatus" || field === "workModes";

  const commit = async () => {
    if (saving) return;
    const next = typeof value === "string" ? value.trim() : value;
    if (JSON.stringify(next) === JSON.stringify(saved)) return onCancel();
    if (required && next.length < (field === "workModes" ? 1 : 2)) {
      setError(field === "workModes" ? "Choose at least one." : `Please enter your ${label.toLowerCase()}.`);
      return;
    }
    setSaving(true);
    setError("");
    const failure = await onSave(next);
    setSaving(false);
    if (failure) setError(failure);
  };

  const shared = {
    id,
    maxLength,
    value: text,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
    onChange: (event: { target: { value: string } }) => setValue(event.target.value),
    className: inputClass,
  };

  return (
    <form
      ref={formRef}
      data-preview-editor
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void commit();
      }}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
      // Typed text also saves when the candidate taps elsewhere. Choices wait for Save.
      onBlur={(event) => {
        if (!isChoice && !event.currentTarget.contains(event.relatedTarget)) void commit();
      }}
      className="space-y-3 py-3"
    >
      {isChoice ? (
        <fieldset>
          <legend className="text-sm font-medium text-foreground">{label}</legend>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {field === "workModes"
              ? WORK_MODES.map((mode) => (
                  <Choice
                    key={mode.value} id={`${id}-${mode.value}`} type="checkbox" name={`${id}-mode`} value={mode.value} label={mode.value} hint={mode.hint}
                    checked={value.includes(mode.value)}
                    onChange={() =>
                      setValue((prev) => {
                        const modes = prev as string[];
                        return modes.includes(mode.value) ? modes.filter((item) => item !== mode.value) : [...modes, mode.value];
                      })
                    }
                  />
                ))
              : EXPERIENCE_CHOICES.map((choice) => (
                  <Choice
                    key={choice.value} id={`${id}-${choice.value}`} type="radio" name={`${id}-experience`} value={choice.value} label={choice.label} hint={choice.hint}
                    checked={value === choice.value} onChange={() => setValue(choice.value)}
                  />
                ))}
          </div>
          {losesJobs && value === "fresher" && (
            <p role="alert" className="mt-2 text-sm font-medium text-amber-800 dark:text-amber-300">
              Saving &quot;Fresher&quot; removes the past jobs in your profile.
            </p>
          )}
        </fieldset>
      ) : (
        <div className="space-y-1.5">
          <label htmlFor={id} className="text-sm font-medium text-foreground">{label}</label>
          {field === "summary" ? <textarea {...shared} rows={5} /> : <input {...shared} type="text" inputMode={field.endsWith("Url") ? "url" : undefined} />}
        </div>
      )}
      {error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{error}</p>}
      {/* preventDefault keeps focus in the field, so a tap on Cancel does not first save on blur. */}
      <div className="flex gap-2" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()}>
        <button type="submit" disabled={saving} className={primaryButtonClass}>
          {saving && <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />} {saving ? "Saving" : "Save"}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={secondaryButtonClass}>Cancel</button>
      </div>
    </form>
  );
};

type Props = {
  profile: PreviewProfile | null;
  email: string;
  photoUrl: string | null;
  photoSaving: boolean;
  onPickPhoto: (file: File) => void;
  resumeName: string | null;
  onOpenResume: () => void;
  notice: string;
  /** Resolves to an error message, or "" once saved. */
  onSaveField: (field: PreviewField, value: string | string[]) => Promise<string>;
  /** A save failed after its editor was closed, so the message needs another place. */
  onUnseenError: (message: string) => void;
  onSelectField: (key: string) => void;
};

const CandidatePreviewTab = ({
  profile, email, photoUrl, photoSaving, onPickPhoto, resumeName, onOpenResume, notice, onSaveField, onUnseenError, onSelectField,
}: Props) => {
  const [active, setActive] = useState<PreviewField | null>(null);
  // Which editor is on screen when a slow save fails; none once the candidate left the tab.
  const openRef = useRef<PreviewField | null>(null);
  useEffect(() => {
    openRef.current = active;
    return () => {
      openRef.current = null;
    };
  }, [active]);
  const close = (field: PreviewField) => {
    // Focus goes back to the Edit button, unless the candidate already moved on.
    const wasInside = openRef.current === field && Boolean(document.activeElement?.closest("[data-preview-editor]"));
    setActive((current) => (current === field ? null : current));
    if (wasInside) window.setTimeout(() => document.getElementById(`preview-edit-${field}`)?.focus(), 0);
  };
  const preferences = profile?.preferences ?? {};
  const details = profile?.experienceDetails ?? {};
  const work = [
    ["Current or last company", details.currentCompany],
    ["Role there", details.designation],
    ["Total experience", details.totalExperience],
    ["Industry worked in", details.industry],
  ].filter(([, value]) => value) as Array<[string, string]>;

  // Older profiles can hold these; employers see them too.
  const personal = [
    ["Gender", profile?.gender],
    ["Date of birth", profile?.dateOfBirth ? new Date(profile.dateOfBirth).toLocaleDateString("en-IN") : ""],
    ["Address", [profile?.address, profile?.pincode].filter(Boolean).join(" - ")],
  ].filter(([, value]) => value) as Array<[string, string]>;

  const row = (label: string, value: ReactNode, action?: ReactNode) => (
    <div className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 whitespace-pre-line break-words text-base font-medium text-foreground">
          {value || <span className="font-normal text-muted-foreground">Not added</span>}
        </dd>
      </div>
      {action}
    </div>
  );

  const editable = (editing: Editing, shown: string) => {
    const { field, label } = editing;
    if (active === field) {
      return (
        <div key={field}>
          <dt className="sr-only">Edit {label.toLowerCase()}</dt>
          <dd>
            <Editor
              {...editing}
              losesJobs={field === "experienceStatus" && Boolean(profile?.experience?.length || work.length)}
              onCancel={() => close(field)}
              onSave={async (value) => {
                const failure = await onSaveField(field, value);
                if (!failure) close(field);
                else if (openRef.current !== field) onUnseenError(failure);
                return failure;
              }}
            />
          </dd>
        </div>
      );
    }
    return row(
      label,
      shown,
      <button id={`preview-edit-${field}`} type="button" onClick={() => setActive(field)} className={`${linkButtonClass} shrink-0 px-2`}>
        <Pencil size={14} aria-hidden="true" /> {shown ? "Edit" : "Add"}
        <span className="sr-only"> {label.toLowerCase()}</span>
      </button>,
    );
  };
  const profileLink = (key: string, label: string, verb = "Change") => (
    <button type="button" onClick={() => onSelectField(key)} className={`${linkButtonClass} shrink-0 px-2`}>
      {verb}<span className="sr-only"> {label} in Profile</span>
    </button>
  );

  const role = preferences.preferredRole ?? "";
  const place = preferences.preferredLocation ?? "";
  const status = profile?.experienceStatus ?? "";
  const sectionTitle = "text-lg font-bold text-foreground";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="flex items-start gap-3 rounded-2xl bg-[#16305a] p-4 text-white sm:p-5">
        <Eye size={22} aria-hidden="true" className="mt-0.5 shrink-0" />
        <div>
          <h2 className="text-base font-bold text-white">This is what an employer sees</h2>
          <p className="mt-0.5 text-sm leading-6 text-white/85">They see it after you apply. You can change a line here, and it saves right away.</p>
        </div>
      </div>
      <p role="status" className={notice ? "px-1 text-sm font-semibold text-green-700 dark:text-green-400" : "sr-only"}>{notice}</p>

      <article aria-label="Your profile as an employer sees it" className={`${cardClass} divide-y divide-border`}>
        <div className="pb-4">
          <div className="flex items-center gap-4">
            <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted text-3xl font-bold text-muted-foreground">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote or blob URL, outside the next/image allow-list
                <img src={photoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span aria-hidden="true">{(profile?.fullName || email || "C").trim().charAt(0).toUpperCase()}</span>
              )}
            </span>
            <div className="min-w-0">
              <p className="break-words font-heading text-xl font-bold leading-tight text-foreground sm:text-2xl">{profile?.fullName || "Name not added"}</p>
              <p className="mt-1 text-sm text-muted-foreground">{[role, place].filter(Boolean).join(", ")}</p>
            </div>
          </div>
          <FilePicker
            id="preview-photo"
            label={photoSaving ? "Saving photo..." : photoUrl ? "Change photo" : "Add photo"}
            accept="image/png,image/jpeg,image/webp"
            disabled={photoSaving}
            onPick={onPickPhoto}
            className={`${secondaryButtonClass} mt-3`}
          />
        </div>

        <dl className="divide-y divide-border">
          {editable({ field: "fullName", label: "Name", value: profile?.fullName ?? "", maxLength: 120, required: true }, profile?.fullName ?? "")}
          {row("Mobile", profile?.phone ? `+91 ${profile.phone}` : "", profileLink("phone", "mobile number", profile?.phone ? "Change" : "Add"))}
          {row("Email", email)}
          {editable({ field: "highestQualification", label: "Qualification", value: profile?.highestQualification ?? "", maxLength: 100, required: true }, profile?.highestQualification ?? "")}
          {editable({ field: "experienceStatus", label: "Experience", value: status }, EXPERIENCE_CHOICES.find((choice) => choice.value === status)?.label ?? "")}
          {personal.map(([label, value]) => <div key={label}>{row(label, value)}</div>)}
          {work.map(([label, value]) => <div key={label}>{row(label, value, profileLink("experienceDetail", label.toLowerCase()))}</div>)}
        </dl>

        <section aria-labelledby="preview-wants" className="pt-5">
          <h3 id="preview-wants" className={sectionTitle}>Job wanted</h3>
          <dl className="divide-y divide-border">
            {editable({ field: "preferredRole", label: "Preferred role", value: role, maxLength: 100, required: true }, role)}
            {editable({ field: "preferredLocation", label: "Preferred location", value: place, maxLength: 100, required: true }, place)}
            {preferences.preferredIndustry && row("Preferred industry", preferences.preferredIndustry, profileLink("preferredIndustry", "preferred industry"))}
          </dl>
        </section>

        <section aria-labelledby="preview-about" className="pt-5">
          <h3 id="preview-about" className={sectionTitle}>About</h3>
          <dl className="divide-y divide-border">
            {editable({ field: "summary", label: "Summary", value: profile?.summary ?? "", maxLength: 1200 }, profile?.summary ?? "")}
            {row("Skills", profile?.skills?.join(", "), profileLink("skills", "skills", profile?.skills?.length ? "Change" : "Add"))}
          </dl>
        </section>

        <section aria-labelledby="preview-links" className="pt-5">
          <h3 id="preview-links" className={sectionTitle}>Resume and links</h3>
          <dl className="divide-y divide-border">
            {row(
              "Resume",
              resumeName,
              resumeName ? (
                <button type="button" onClick={onOpenResume} className={`${linkButtonClass} shrink-0 px-2`}>Open<span className="sr-only"> resume</span></button>
              ) : (
                profileLink("resume", "resume", "Add")
              ),
            )}
            {editable({ field: "linkedinUrl", label: "LinkedIn", value: profile?.linkedinUrl ?? "" }, profile?.linkedinUrl ?? "")}
            {editable({ field: "portfolioUrl", label: "Portfolio", value: profile?.portfolioUrl ?? "" }, profile?.portfolioUrl ?? "")}
          </dl>
        </section>
      </article>

      <section aria-labelledby="preview-private" className={cardClass}>
        <h3 id="preview-private" className={sectionTitle}>Not on the employer&apos;s page</h3>
        <dl>
          {editable({ field: "workModes", label: "Work mode", value: preferences.workModes ?? [], required: true }, preferences.workModes?.join(", ") ?? "")}
        </dl>
      </section>
    </div>
  );
};

export default CandidatePreviewTab;
