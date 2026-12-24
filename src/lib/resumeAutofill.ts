// Merges what the server read from a resume into the profile form. The server has already
// checked every value against the profile limits (backend/src/services/resumeAutofill.service.js).
import { meaningful } from "../../backend/src/shared/profileCompletion.js";

export type JobEntry = { company: string; role: string; startDate: string; endDate: string; current: boolean };

export type ProfileForm = {
  fullName: string;
  phone: string;
  city: string;
  college: string;
  linkedinUrl: string;
  portfolioUrl: string;
  highestQualification: string;
  // "" until the candidate picks one, so the score never counts an unchosen default.
  experienceStatus: "" | "fresher" | "experienced";
  experienceDetails: { currentCompany: string; designation: string; totalExperience: string; industry: string };
  experience: JobEntry[];
  preferences: {
    preferredRole: string;
    preferredLocation: string;
    preferredIndustry: string;
    workModes: Array<"On-site" | "Hybrid" | "Remote">;
  };
  summary: string;
  skillsText: string;
  projects: Array<{ name: string; description: string }>;
  certifications: Array<{ name: string; institute: string }>;
  referral: string;
};

export const EMPTY_PROFILE_FORM: ProfileForm = {
  fullName: "",
  phone: "",
  city: "",
  college: "",
  linkedinUrl: "",
  portfolioUrl: "",
  highestQualification: "",
  experienceStatus: "",
  experienceDetails: { currentCompany: "", designation: "", totalExperience: "", industry: "" },
  experience: [],
  preferences: { preferredRole: "", preferredLocation: "", preferredIndustry: "", workModes: [] },
  summary: "",
  skillsText: "",
  projects: [],
  certifications: [],
  referral: "",
};

/** Off until POST /resumes/autofill is live and checked on real resumes; the privacy policy line ships with it. */
export const RESUME_AUTOFILL_ON: boolean = false;

/** `data.fields` of POST /resumes/autofill. Anything the resume does not state is left out. */
export type AutofillFields = {
  fullName?: string;
  mobile?: string;
  city?: string;
  college?: string;
  highestQualification?: string;
  experienceStatus?: "fresher" | "experienced";
  summary?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  preferredRole?: string;
  preferredIndustry?: string;
  skills?: string[];
  experience?: JobEntry[];
  projects?: ProfileForm["projects"];
  certifications?: ProfileForm["certifications"];
};

type PlainKey = Exclude<keyof AutofillFields, "mobile" | "skills" | "preferredRole" | "preferredIndustry">;
/** Named after the form's own fields. */
export type AutofillKey = PlainKey | "phone" | "skillsText" | "preferredRole" | "preferredIndustry";
/** What the last resume put in each field, to tell those values from the candidate's own. */
export type FilledValues = Partial<Record<AutofillKey, unknown>>;

const formValue = (form: ProfileForm, key: AutofillKey): unknown =>
  key === "preferredRole" || key === "preferredIndustry" ? form.preferences[key] : form[key];

const isEmpty = (value: unknown) =>
  Array.isArray(value)
    ? !value.some((row) => Object.values(row).some((cell) => typeof cell === "string" && cell.trim()))
    : !meaningful(value);

/** True while a field still holds exactly what the resume put there (editing it clears the mark). */
export const isFromResume = (form: ProfileForm, key: AutofillKey, filled: FilledValues) =>
  key in filled && JSON.stringify(formValue(form, key)) === JSON.stringify(filled[key]);

/**
 * Fills only empty fields; whatever the candidate typed stays. `previous` is what an earlier
 * resume filled: values still untouched since then may be replaced by the newer resume.
 */
export const mergeResumeFields = (form: ProfileForm, fields: AutofillFields | null, previous: FilledValues = {}) => {
  const { mobile, skills, ...rest } = fields ?? {};
  // experienceStatus comes before experience: the jobs depend on it.
  const read: FilledValues = {
    experienceStatus: undefined,
    ...rest,
    phone: mobile,
    skillsText: skills?.join(", "),
  };
  const next: ProfileForm = { ...form, preferences: { ...form.preferences } };
  const filled: FilledValues = {};

  for (const key of Object.keys({ ...read, ...previous }) as AutofillKey[]) {
    const untouched = isFromResume(form, key, previous);
    // Jobs are discarded on save for a fresher, so don't show any.
    const usable = !isEmpty(read[key]) && !(key === "experience" && next.experienceStatus === "fresher");
    if (usable && (untouched || isEmpty(formValue(form, key)))) {
      Object.assign(key === "preferredRole" || key === "preferredIndustry" ? next.preferences : next, { [key]: read[key] });
      filled[key] = read[key];
    } else if (untouched) {
      filled[key] = previous[key];
    }
  }
  return { form: next, filled };
};
