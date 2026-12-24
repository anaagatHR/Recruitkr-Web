"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";

import { APPLICATION_STATUS, type ApplicationStatus } from "@/lib/candidateNextStep";
import { cn } from "@/lib/utils";

// Shared look of the candidate dashboard tabs: one card, two buttons, one input, one empty state.
const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#264a7f] dark:focus-visible:outline-[#7da7df]";
const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

export const cardClass = "rounded-2xl border border-border bg-card p-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)] sm:p-6";
export const primaryButtonClass = `${button} bg-[#264a7f] text-white hover:bg-[#1e3a6a]`;
export const secondaryButtonClass = `${button} border border-border bg-card text-foreground hover:bg-muted`;
export const linkButtonClass = `inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-[#264a7f] underline-offset-4 hover:underline dark:text-[#7da7df] ${focusRing}`;
// 16px text on phones: iOS zooms the page into anything smaller when it gets focus.
export const inputClass = `min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground dark:[color-scheme:dark] sm:text-sm ${focusRing}`;

export const EmptyState = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
    <p className="font-semibold text-foreground">{title}</p>
    {children ? <p className="max-w-sm text-sm text-muted-foreground">{children}</p> : null}
    {action ? <div className="mt-2">{action}</div> : null}
  </div>
);

export const StatusChip = ({ status }: { status: ApplicationStatus }) => (
  <span
    className={cn(
      "inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
      (APPLICATION_STATUS[status] ?? APPLICATION_STATUS.applied).className,
    )}
  >
    {APPLICATION_STATUS[status]?.label ?? status}
  </span>
);

export const ListSkeleton = ({ label }: { label: string }) => (
  <div role="status" aria-label={label} className="space-y-3">
    {[0, 1, 2].map((row) => (
      <div key={row} className="skeleton h-28 w-full rounded-2xl" />
    ))}
  </div>
);

type FilePickerProps = {
  id: string;
  label: ReactNode;
  accept: string;
  onPick: (file: File) => void;
  disabled?: boolean;
  className?: string;
  describedBy?: string;
};

/** A file input that looks like a button; the real input keeps keyboard and screen reader use. */
export const FilePicker = ({ id, label, accept, onPick, disabled, className = secondaryButtonClass, describedBy }: FilePickerProps) => (
  <label
    className={cn(
      className,
      "relative cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#264a7f] dark:focus-within:outline-[#7da7df]",
      disabled && "pointer-events-none opacity-60",
    )}
  >
    {label}
    <input
      id={id}
      type="file"
      accept={accept}
      aria-describedby={describedBy}
      disabled={disabled}
      className="sr-only"
      onChange={(event) => {
        const file = event.target.files?.[0];
        // Cleared so picking the same file again still counts as a change.
        event.target.value = "";
        if (file) onPick(file);
      }}
    />
  </label>
);

export const WORK_MODES = [
  { value: "On-site", hint: "At the workplace" },
  { value: "Hybrid", hint: "Some days at home" },
  { value: "Remote", hint: "From home" },
] as const;
export const EXPERIENCE_CHOICES = [
  { value: "fresher", label: "Fresher", hint: "No job yet" },
  { value: "experienced", label: "Experienced", hint: "Worked before" },
] as const;

type ChoiceProps = {
  id: string;
  type: "radio" | "checkbox";
  name: string;
  value: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
};

export const Choice = ({ id, type, name, value, label, hint, checked, onChange }: ChoiceProps) => (
  <label
    className={cn(
      "relative flex min-h-16 cursor-pointer flex-col justify-center rounded-xl border-2 px-3 py-2 transition",
      "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#264a7f] dark:focus-within:outline-[#7da7df]",
      checked
        ? "border-[#264a7f] bg-[#264a7f]/10 dark:border-[#7da7df] dark:bg-[#7da7df]/15"
        : "border-border bg-background hover:border-[#264a7f]/50",
    )}
  >
    <input id={id} type={type} name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
    <span className="text-sm font-semibold text-foreground">{label}</span>
    {checked && (
      <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#264a7f] text-white dark:bg-[#7da7df] dark:text-slate-950" aria-hidden="true">
        <Check size={14} />
      </span>
    )}
    <span className="text-xs text-muted-foreground">{hint}</span>
  </label>
);
