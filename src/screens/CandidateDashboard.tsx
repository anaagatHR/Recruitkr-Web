"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@/compat/router";
import { BriefcaseBusiness, FileText, House, MessageSquare, Pencil, UserCircle2 } from "lucide-react";
import DashboardLayout, { type DashboardNavItem } from "@/components/DashboardLayout";
import { applyToJobRequest } from "@/lib/jobs";
import { API_BASE, apiDelete, apiGet, apiPatch, apiPost, DIRECT_API_BASE } from "@/lib/api";
import { ApiClientError } from "@/lib/apiError";
import { clearSession, getSession } from "@/lib/auth";
import { useServerEvents, type SseConnectionStatus } from "@/hooks/useServerEvents";
import { tryAutoLogin } from "@/lib/autoLogin";
import { useTabHistory } from "@/hooks/useTabHistory";
import { useToast } from "@/hooks/use-toast";
import ApplyReviewDialog from "@/components/dashboard/ApplyReviewDialog";
import CandidateAppliedTab from "@/components/dashboard/CandidateAppliedTab";
import CandidateHomeTab from "@/components/dashboard/CandidateHomeTab";
import CandidateJobsTab, {
  NO_JOB_FILTERS,
  type CandidateJob,
  type CandidateJobsMeta,
  type JobFilters,
  type MissingProfileField,
  type ProfileGateSummary,
} from "@/components/dashboard/CandidateJobsTab";
import CandidatePreviewTab, { type PreviewField } from "@/components/dashboard/CandidatePreviewTab";
import CandidateProfileTab, { type ResumeRead } from "@/components/dashboard/CandidateProfileTab";
import { EmptyState, primaryButtonClass } from "@/components/dashboard/ui";
import type { CandidateApplication } from "@/lib/candidateNextStep";
import { computeProfileCompletion, type CompletionField, type CompletionResult } from "@/lib/profileCompletion";
import { EMPTY_PROFILE_FORM, mergeResumeFields, RESUME_AUTOFILL_ON, type AutofillFields, type FilledValues, type ProfileForm } from "@/lib/resumeAutofill";
import { uploadFile, validateUploadFile } from "@/lib/uploadFile";
import Messages from "./Messages";
const JOBS_PAGE_LIMIT = 20;
// Personalised feed: applied jobs are excluded server-side before paginating,
// so meta.total matches what the page shows (audit P1-2).
const candidateJobsUrl = (page: number) => `/jobs/for-me?page=${page}&limit=${JOBS_PAGE_LIMIT}&excludeApplied=true`;

// Completion checklist item -> the editor control it should focus.
const FIELD_CONTROL_IDS: Record<string, string> = {
  fullName: "cp-full-name",
  phone: "cp-phone",
  qualification: "cp-qualification",
  experienceStatus: "cp-experience-fresher",
  summary: "cp-summary",
  skills: "cp-skills",
  preferredRole: "cp-preferred-role",
  preferredLocation: "cp-preferred-location",
  preferredIndustry: "cp-preferred-industry",
  workModes: "cp-workmode-On-site",
  resume: "cp-resume-file",
  photo: "cp-photo-file",
  certifications: "cp-certificate-file",
  projects: "cp-add-project",
  introVideo: "cp-videos",
};

// The AI read may take 25 s on the server, plus the upload on a slow phone connection.
const AUTOFILL_TIMEOUT_MS = 60_000;

const DASHBOARD_TABS = ["overview", "jobs", "applications", "messages", "profile", "preview"] as const;
type DashboardTab = (typeof DASHBOARD_TABS)[number];
const TAB_TITLES: Record<DashboardTab, string> = {
  overview: "Home",
  jobs: "Jobs",
  applications: "Applied",
  messages: "Chat",
  profile: "Profile",
  preview: "Preview",
};

// Stable empty values so memo/effect dependencies don't change every render.
const EMPTY_APPLICATIONS: CandidateApplicationsResponse["data"] = [];
const EMPTY_JOBS: JobsResponse["data"] = [];
const EMPTY_CERTIFICATES: CandidateCertificatesResponse["data"] = [];

type ResumeMeta = {
  resumeType: "uploaded" | "generated";
  resumeId?: string;
  resumeUrl?: string;
  resumeFileId?: string;
  fileName?: string;
};

// One cache entry per server resource (audit §4.5, P2-5). Switching tabs reads
// the cache; data refreshes on SSE events, after mutations, and on window focus
// once stale — never on a timer while live updates are connected.
const candidateKeys = {
  all: ["candidate"] as const,
  dashboard: ["candidate", "dashboard"] as const,
  profile: ["candidate", "profile"] as const,
  applications: ["candidate", "applications"] as const,
  resume: ["candidate", "resume"] as const,
  certificates: ["candidate", "certificates"] as const,
  jobs: ["candidate", "jobs"] as const,
  jobsPage: (page: number) => ["candidate", "jobs", { page }] as const,
};

const authGet = <T,>(path: string, signal: AbortSignal) => apiGet<T>(path, { auth: true, signal });

const dashboardQueryOptions = queryOptions({
  queryKey: candidateKeys.dashboard,
  queryFn: ({ signal }) => authGet<CandidateDashboardResponse>("/dashboards/candidate", signal).then((res) => res.data),
});

const profileQueryOptions = queryOptions({
  queryKey: candidateKeys.profile,
  queryFn: ({ signal }) => authGet<CandidateProfileResponse>("/users/candidate/me", signal).then((res) => res.data),
});

const applicationsQueryOptions = queryOptions({
  queryKey: candidateKeys.applications,
  queryFn: ({ signal }) =>
    authGet<CandidateApplicationsResponse>("/jobs/applications/mine", signal).then((res) => res.data),
});

const resumeQueryOptions = queryOptions({
  queryKey: candidateKeys.resume,
  queryFn: ({ signal }) =>
    authGet<{ success: boolean; data: ResumeMeta }>("/resumes/mine", signal)
      .then((res): ResumeMeta | null => res.data)
      // No resume saved yet is a normal state, not an error.
      .catch((err) => {
        if (err instanceof ApiClientError && err.status === 404) return null;
        throw err;
      }),
});

const certificatesQueryOptions = queryOptions({
  queryKey: candidateKeys.certificates,
  queryFn: ({ signal }) =>
    authGet<CandidateCertificatesResponse>("/users/candidate/certificates", signal).then((res) => res.data || []),
});

const jobsPageQueryOptions = (page: number) =>
  queryOptions({
    queryKey: candidateKeys.jobsPage(page),
    queryFn: ({ signal }) => authGet<JobsResponse>(candidateJobsUrl(page), signal),
    staleTime: 60_000,
  });
// The chip must never claim "Live" while the dashboard is failing to load (audit §6.6).
const LIVE_STATUS_META: Record<SseConnectionStatus | "degraded", { label: string; className: string }> = {
  connecting: { label: "Connecting…", className: "border-amber-200 bg-amber-50 text-amber-800" },
  connected: { label: "Live", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  reconnecting: { label: "Reconnecting…", className: "border-amber-200 bg-amber-50 text-amber-800" },
  disconnected: { label: "Offline — updates paused", className: "border-slate-300 bg-slate-100 text-slate-700" },
  degraded: { label: "Having trouble loading", className: "border-red-200 bg-red-50 text-red-700" },
};

type CandidateDashboardResponse = {
  success: boolean;
  data: {
    stats: {
      applicationsSent: number;
      interviewCalls: number;
      offersReceived: number;
      profileCompletion: number;
    };
    completion?: ProfileGateSummary & {
      gateEnabled: boolean;
      missingOptional: MissingProfileField[];
      fields: CompletionField[];
    };
    applications: CandidateApplication[];
    profile?: CandidateProfileResponse["data"];
  };
};

type CandidateApplicationsResponse = {
  success: boolean;
  data: CandidateApplication[];
};

type ExperienceEntry = {
  company?: string;
  role?: string;
  startDate?: string; // YYYY-MM
  endDate?: string; // YYYY-MM, empty when current
  current?: boolean;
};

type CandidateProfileResponse = {
  success: boolean;
  data: {
    recruitkrId?: string;
    profileRevision?: number;
    fullName?: string;
    dateOfBirth?: string;
    gender?: string;
    address?: string;
    pincode?: string;
    linkedinUrl?: string;
    portfolioUrl?: string;
    phone?: string;
    city?: string;
    college?: string;
    highestQualification?: string;
    experienceStatus?: "fresher" | "experienced";
    experienceDetails?: {
      currentCompany?: string;
      designation?: string;
      totalExperience?: string;
      industry?: string;
    };
    experience?: ExperienceEntry[];
    preferences?: {
      preferredRole?: string;
      preferredLocation?: string;
      preferredIndustry?: string;
      workModes?: Array<"On-site" | "Hybrid" | "Remote">;
    };
    summary?: string;
    skills?: string[];
    projects?: Array<{ name?: string; description?: string }>;
    certifications?: Array<{ name?: string; institute?: string }>;
    referral?: string;
    profilePhotoUrl?: string;
    profilePhotoFileId?: string;
  };
};

type CandidateCertificatesResponse = {
  success: boolean;
  data: Array<{
    id: string;
    title?: string;
    fileName: string;
    url?: string;
    fileId?: string;
    mimeType: string;
    size: number;
    createdAt: string;
  }>;
};

type JobsResponse = {
  success: boolean;
  data: CandidateJob[];
  meta: CandidateJobsMeta;
};

const profileToForm = (profile: CandidateProfileResponse["data"]): ProfileForm => ({
  fullName: profile.fullName || "",
  phone: profile.phone || "",
  city: profile.city || "",
  college: profile.college || "",
  linkedinUrl: profile.linkedinUrl || "",
  portfolioUrl: profile.portfolioUrl || "",
  highestQualification: profile.highestQualification || "",
  experienceStatus: profile.experienceStatus || "",
  experienceDetails: {
    currentCompany: profile.experienceDetails?.currentCompany || "",
    designation: profile.experienceDetails?.designation || "",
    totalExperience: profile.experienceDetails?.totalExperience || "",
    industry: profile.experienceDetails?.industry || "",
  },
  experience: (profile.experience?.length
    ? profile.experience
    : // Profiles saved before the work-history block: seed it from the old single job.
      profile.experienceDetails?.currentCompany || profile.experienceDetails?.designation
      ? [{ company: profile.experienceDetails.currentCompany, role: profile.experienceDetails.designation, current: true } as ExperienceEntry]
      : []
  ).map((entry) => ({
    company: entry?.company || "",
    role: entry?.role || "",
    startDate: entry?.startDate || "",
    endDate: entry?.endDate || "",
    current: Boolean(entry?.current),
  })),
  preferences: {
    preferredRole: profile.preferences?.preferredRole || "",
    preferredLocation: profile.preferences?.preferredLocation || "",
    preferredIndustry: profile.preferences?.preferredIndustry || "",
    workModes: profile.preferences?.workModes || [],
  },
  summary: profile.summary || "",
  skillsText: (profile.skills || []).join(", "),
  projects: (profile.projects || []).map((p) => ({ name: p?.name || "", description: p?.description || "" })),
  certifications: (profile.certifications || []).map((c) => ({ name: c?.name || "", institute: c?.institute || "" })),
  referral: profile.referral || "",
});

const CandidateDashboard = () => {
  const navigate = useNavigate();
  // "profile" is the editor and "preview" the read-only employer view (audit P2-1:
  // they used to be labelled the other way round).
  const [tab, setTab] = useState<DashboardTab>("overview");
  // Back button (incl. phone) steps through tabs, leaving the page from Overview;
  // ?tab= makes each tab linkable (audit P2-4).
  useTabHistory(tab, setTab, "overview", { urlParam: "tab", validTabs: DASHBOARD_TABS });
  const [chatApplicationId, setChatApplicationId] = useState<string | null>(null);
  const { toast } = useToast();
  // Other action failures (uploads, downloads, logout) become a toast that stays
  // until dismissed — the global "Backend is unavailable" banner is gone (audit P0-6).
  const setError = (message: string) => {
    if (message) toast({ variant: "destructive", title: "That didn't work", description: message, duration: Infinity });
  };
  const [currentJobsPage, setCurrentJobsPage] = useState(1);
  const [jobFilters, setJobFilters] = useState<JobFilters>(NO_JOB_FILTERS);
  const [applyLoadingJobId, setApplyLoadingJobId] = useState<string | null>(null);
  // Apply review sheet: the job being reviewed and that attempt's error (audit §6.4).
  const [reviewJob, setReviewJob] = useState<JobsResponse["data"][number] | null>(null);
  const [applyError, setApplyError] = useState("");
  // Save failures are shown next to the Save button, not in a global banner.
  const [saveError, setSaveError] = useState("");
  // 412: the profile changed elsewhere since this form was filled.
  const [profileConflict, setProfileConflict] = useState(false);
  const [expandedApplicationId, setExpandedApplicationId] = useState<string | null>(null);
  const [resumeSaving, setResumeSaving] = useState(false);
  const [resumeDownloading, setResumeDownloading] = useState(false);
  const [resumeNotice, setResumeNotice] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [profilePhotoLoading, setProfilePhotoLoading] = useState(false);
  const [certificateUploading, setCertificateUploading] = useState(false);
  // Initialise to null so server HTML and the first client render match (session
  // lives in localStorage, browser-only). The boot effect sets it after mount.
  const [sessionState, setSessionState] = useState<ReturnType<typeof getSession>>(null);

  const queryClient = useQueryClient();
  const isCandidateSession = Boolean(sessionState?.accessToken && sessionState.user.role === "candidate");

  // Live updates replace the old 5-second poll: a server event invalidates
  // exactly the resources it changed.
  const { status: liveStatus } = useServerEvents({
    enabled: isCandidateSession,
    onEvent: ({ type }) => {
      if (type === "application-created" || type === "application-updated" || type === "message") {
        void queryClient.invalidateQueries({ queryKey: candidateKeys.dashboard });
        void queryClient.invalidateQueries({ queryKey: candidateKeys.applications });
      }
      if (type === "application-created" || type === "application-updated") {
        void queryClient.invalidateQueries({ queryKey: candidateKeys.jobs });
      }
    },
  });
  // Only while the live channel is down do status changes need a (slow) poll.
  const fallbackPoll = liveStatus === "connected" ? false : 60_000;

  const dashboardQuery = useQuery({ ...dashboardQueryOptions, enabled: isCandidateSession, refetchInterval: fallbackPoll });
  const profileQuery = useQuery({ ...profileQueryOptions, enabled: isCandidateSession });
  const applicationsQuery = useQuery({
    ...applicationsQueryOptions,
    enabled: isCandidateSession,
    refetchInterval: fallbackPoll,
  });
  const resumeQuery = useQuery({ ...resumeQueryOptions, enabled: isCandidateSession });
  // keepPreviousData: the current page stays on screen while the next one loads.
  const jobsQuery = useQuery({
    ...jobsPageQueryOptions(currentJobsPage),
    enabled: isCandidateSession,
    placeholderData: keepPreviousData,
  });
  // Certificates are only shown in the editor: fetched on first visit, not on load.
  const certificatesQuery = useQuery({ ...certificatesQueryOptions, enabled: isCandidateSession && tab === "profile" });

  const loading = isCandidateSession && dashboardQuery.isPending;
  const dashboard = dashboardQuery.data ?? null;
  const profile = profileQuery.data ?? dashboard?.profile ?? null;
  const applications = applicationsQuery.data ?? EMPTY_APPLICATIONS;
  const jobs = jobsQuery.data?.data ?? EMPTY_JOBS;
  const jobsMeta = jobsQuery.data?.meta ?? null;
  const jobsLoadingMore = jobsQuery.isPlaceholderData;
  const resumeMeta = resumeQuery.data ?? null;
  const certificates = certificatesQuery.data ?? EMPTY_CERTIFICATES;
  const profilePhotoUrl = profile?.profilePhotoUrl || null;
  const loadErrorMessage = dashboardQuery.error?.message || jobsQuery.error?.message || applicationsQuery.error?.message || resumeQuery.error?.message || "";

  // Optimistic concurrency (audit P1-4). Every profile write sends If-Match with
  // a revision; the server answers 412 if someone else saved in between.
  // formRevisionRef is the revision the editor form was filled from — full-form
  // saves must use it, not the latest cached profile (a background refetch can
  // bring in another tab's change the form never saw).
  const formRevisionRef = useRef<number | null>(null);
  const patchProfile = async (payload: Record<string, unknown>, revision: number | null | undefined = profile?.profileRevision) => {
    const res = await apiPatch<CandidateProfileResponse>("/users/candidate/me", payload, {
      auth: true,
      headers: typeof revision === "number" ? { "If-Match": `"${revision}"` } : {},
    });
    // This tab's own write: if the form was in sync before it, it still is.
    if (formRevisionRef.current === revision) formRevisionRef.current = res.data?.profileRevision ?? null;
    return res;
  };

  // Cache writers/invalidators keep the existing save handlers unchanged.
  const setProfile = (data: CandidateProfileResponse["data"]) =>
    queryClient.setQueryData(profileQueryOptions.queryKey, data);
  const setResumeMeta = (next: ResumeMeta | null | ((prev: ResumeMeta | null | undefined) => ResumeMeta | null)) =>
    queryClient.setQueryData(resumeQueryOptions.queryKey, next);
  const refreshDashboard = () => queryClient.invalidateQueries({ queryKey: candidateKeys.dashboard });
  const refreshApplications = () => queryClient.invalidateQueries({ queryKey: candidateKeys.applications });
  const refreshResumeMeta = () => queryClient.invalidateQueries({ queryKey: candidateKeys.resume });
  const refreshJobs = () => queryClient.invalidateQueries({ queryKey: candidateKeys.jobs });
  const loadCertificates = () => queryClient.invalidateQueries({ queryKey: candidateKeys.certificates });

  const [resumeForm, setResumeForm] = useState<ProfileForm>(EMPTY_PROFILE_FORM);
  // What the server has, to know whether the form holds unsaved changes.
  const [savedForm, setSavedForm] = useState<ProfileForm>(EMPTY_PROFILE_FORM);
  const [formVersion, setFormVersion] = useState(0);
  const [filledFromResume, setFilledFromResume] = useState<FilledValues>({});
  const [resumeRead, setResumeRead] = useState<ResumeRead>({ status: "idle" });
  // The resume reply arrives seconds later and must merge into what is on screen by then.
  const latestFormRef = useRef({ form: resumeForm, filled: filledFromResume });
  useEffect(() => {
    latestFormRef.current = { form: resumeForm, filled: filledFromResume };
  }, [resumeForm, filledFromResume]);
  const [profilePhotoPreviewUrl, setProfilePhotoPreviewUrl] = useState<string | null>(null);
  const profilePhotoPreviewObjectUrlRef = useRef<string | null>(null);

  /** `submitted` is the form a save sent: anything typed since then is newer, so it stays. */
  const syncResumeFormFromProfile = (profileData?: CandidateProfileResponse["data"] | null, submitted?: ProfileForm) => {
    if (!profileData) return;
    formRevisionRef.current = typeof profileData.profileRevision === "number" ? profileData.profileRevision : null;

    const next = profileToForm(profileData);
    setSavedForm(next);
    setFormVersion((version) => version + 1);
    if (submitted && latestFormRef.current.form !== submitted) return;
    setFilledFromResume({});
    setResumeForm(next);
  };

  useEffect(() => {
    if (!profilePhotoUrl || !profilePhotoPreviewUrl) return;

    if (profilePhotoPreviewObjectUrlRef.current) {
      URL.revokeObjectURL(profilePhotoPreviewObjectUrlRef.current);
      profilePhotoPreviewObjectUrlRef.current = null;
    }
    setProfilePhotoPreviewUrl(null);
  }, [profilePhotoPreviewUrl, profilePhotoUrl]);

  useEffect(() => {
    return () => {
      if (profilePhotoPreviewObjectUrlRef.current) {
        URL.revokeObjectURL(profilePhotoPreviewObjectUrlRef.current);
      }
    };
  }, []);

  // Fill the editor once, when the profile first arrives. Later background
  // refreshes must not overwrite what the candidate is typing; saves re-sync
  // explicitly via syncResumeFormFromProfile(res.data).
  const formSyncedRef = useRef(false);
  useEffect(() => {
    if (formSyncedRef.current || !profile) return;
    formSyncedRef.current = true;
    syncResumeFormFromProfile(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately once per mount, see above
  }, [profile]);

  // After a 412: fetch the latest saved profile and refill the form from it.
  const reloadProfileForm = async () => {
    const latest = await queryClient.fetchQuery({ ...profileQueryOptions, staleTime: 0 });
    syncResumeFormFromProfile(latest);
    setProfileConflict(false);
    setSaveError("");
    setResumeNotice("Loaded your latest saved profile. Make your change again, then save.");
  };

  // On an auth failure the API layer clears the dead session; rather than
  // showing a broken dashboard, send the user to login to sign in again.
  useEffect(() => {
    if (dashboardQuery.isError && !getSession()?.accessToken) {
      navigate("/login?role=candidate", { replace: true });
    }
  }, [dashboardQuery.isError, navigate]);

  useEffect(() => {
    const boot = async () => {
      let session = getSession();
      if (!session?.accessToken) {
        session = await tryAutoLogin();
      }

      setSessionState(session);

      if (!session?.accessToken) {
        navigate("/login?role=candidate");
        return;
      }

      // The stored session belongs to a different role (e.g. a client signed in
      // on this browser). Send them to their own dashboard rather than logging
      // them out, so a refresh never dumps a valid session at the login page.
      if (session.user.role !== "candidate") {
        navigate(session.user.role === "client" ? "/dashboard/client" : "/login");
        return;
      }
      // Data loads from here via the queries above (enabled by sessionState).
    };

    void boot();
  }, []);

  useEffect(() => {
    if (!applications.length) {
      setExpandedApplicationId(null);
      return;
    }

    setExpandedApplicationId((current) => {
      if (current && applications.some((application) => application._id === current)) {
        return current;
      }
      return null;
    });
  }, [applications]);

  // The ring in the editor recomputes from unsaved edits with the server's own
  // scoring function, so it moves as the candidate types (display only — the
  // server re-derives the score before letting anyone apply).
  const liveCompletion = useMemo((): CompletionResult | null => {
    if (!profile) return null;
    return computeProfileCompletion({
      profile: {
        ...profile,
        fullName: resumeForm.fullName,
        college: resumeForm.college,
        highestQualification: resumeForm.highestQualification,
        experienceStatus: resumeForm.experienceStatus,
        experience: resumeForm.experience,
        summary: resumeForm.summary,
        skills: resumeForm.skillsText.split(","),
        preferences: resumeForm.preferences,
        projects: resumeForm.projects,
        certifications: resumeForm.certifications,
      },
      user: { email: sessionState?.user.email, mobile: resumeForm.phone },
      resume: resumeFile ? { resumeType: "uploaded", resumeFileId: "pending-upload" } : resumeMeta,
      certificateFileCount: certificates.length,
    }) as CompletionResult;
  }, [profile, resumeForm, resumeFile, resumeMeta, certificates, sessionState]);

  const formDirty = useMemo(
    () => Boolean(resumeFile) || JSON.stringify(resumeForm) !== JSON.stringify(savedForm),
    [resumeFile, resumeForm, savedForm],
  );

  // Open the editor and move focus straight to the control for a checklist item
  // (audit §6.2). Runs after the tab renders so the target exists.
  const focusProfileField = (key: string) => {
    setTab("profile");
    window.setTimeout(() => {
      const id =
        key === "experienceDetail"
          ? resumeForm.experienceStatus !== "experienced"
            ? "cp-experience-fresher"
            : resumeForm.experience.length
              ? "cp-exp-0-company"
              : "cp-add-job"
          : FIELD_CONTROL_IDS[key];
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      const section = target.closest("details");
      if (section) section.open = true;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
      target.focus({ preventScroll: true });
    }, 0);
  };

  // Blocked from applying: take the candidate to the first thing still missing.
  const openProfileGate = (summary?: Partial<ProfileGateSummary> | null) => {
    const first = summary?.missingRequired?.[0]?.key ?? dashboard?.completion?.missingRequired?.[0]?.key;
    if (first) focusProfileField(first);
    else setTab("profile");
  };

  const applyToJob = async (job: JobsResponse["data"][number], note: string) => {
    if (applyLoadingJobId) return;
    setApplyLoadingJobId(job._id);
    setApplyError("");
    try {
      await applyToJobRequest(job._id, { note, declarationAccepted: true });
      setReviewJob(null);
      toast({ title: "Application sent", description: `Applied to ${job.jobTitle}. The employer can now message you.` });
      await Promise.all([refreshDashboard(), refreshApplications(), refreshJobs()]);
      // The application now lives as a chat thread with the employer.
      openChat();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "PROFILE_INCOMPLETE") {
        setReviewJob(null);
        openProfileGate(err.data as Partial<ProfileGateSummary>);
        return;
      }
      if (err instanceof ApiClientError && err.code === "RESUME_REQUIRED") {
        setReviewJob(null);
        toast({ title: "Upload your resume to apply", description: "Employers need your resume. Upload it here, then apply." });
        focusProfileField("resume");
        return;
      }
      if (err instanceof ApiClientError && err.code === "ALREADY_APPLIED") {
        void Promise.all([refreshApplications(), refreshJobs()]);
      }
      // Shown inside the sheet; resubmitting reuses the same idempotency key, so it is safe.
      setApplyError(err instanceof Error ? err.message : "We couldn't send your application.");
    } finally {
      setApplyLoadingJobId(null);
    }
  };

  const saveResume = async () => {
    setResumeSaving(true);
    setSaveError("");
    setResumeNotice("");
    try {
      const skills = resumeForm.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const projects = (resumeForm.projects || [])
        .map((p) => ({ name: p.name.trim(), description: p.description.trim() }))
        .filter((p) => p.name || p.description);

      const certifications = (resumeForm.certifications || [])
        .map((c) => ({ name: c.name.trim(), institute: c.institute.trim() }))
        .filter((c) => c.name || c.institute);

      const experience = resumeForm.experience
        .map((entry) => ({
          company: entry.company.trim(),
          role: entry.role.trim(),
          startDate: entry.startDate,
          endDate: entry.current ? "" : entry.endDate,
          current: entry.current,
        }))
        .filter((entry) => entry.company || entry.role);

      const payload: Record<string, unknown> = {
        experienceStatus: resumeForm.experienceStatus || undefined,
        summary: resumeForm.summary.trim(),
        skills,
        projects,
        certifications,
        referral: resumeForm.referral.trim(),
        city: resumeForm.city.trim(),
        college: resumeForm.college.trim(),
        linkedinUrl: resumeForm.linkedinUrl.trim(),
        portfolioUrl: resumeForm.portfolioUrl.trim(),
      };

      // Name and phone can't be cleared once set: only send them when filled.
      const fullName = resumeForm.fullName.trim();
      if (fullName) payload.fullName = fullName;
      const phone = resumeForm.phone.trim();
      if (phone) payload.mobile = phone;

      const highestQualification = resumeForm.highestQualification.trim();
      if (highestQualification) {
        payload.highestQualification = highestQualification;
      }

      const preferredRole = resumeForm.preferences.preferredRole.trim();
      const preferredLocation = resumeForm.preferences.preferredLocation.trim();
      const preferredIndustry = resumeForm.preferences.preferredIndustry.trim();
      const workModes = resumeForm.preferences.workModes;
      if (preferredRole || preferredLocation || preferredIndustry || workModes.length) {
        payload.preferences = {
          ...(preferredRole ? { preferredRole } : {}),
          ...(preferredLocation ? { preferredLocation } : {}),
          ...(preferredIndustry ? { preferredIndustry } : {}),
          ...(workModes.length ? { workModes } : {}),
        };
      }

      if (resumeForm.experienceStatus === "experienced") {
        // currentCompany/designation are derived server-side from the experience entries.
        payload.experienceDetails = {
          totalExperience: resumeForm.experienceDetails.totalExperience.trim(),
          industry: resumeForm.experienceDetails.industry.trim(),
        };
      }
      // Also without a chosen status, so jobs read from a resume survive a save made before answering it.
      if (resumeForm.experienceStatus === "experienced" || (!resumeForm.experienceStatus && experience.length)) {
        payload.experience = experience;
      }

      if (resumeFile) {
        const asset = await uploadFile(resumeFile, "resumes");
        payload.resumeType = "uploaded";
        payload.resumeUrl = asset.url;
        payload.resumeFileId = asset.fileId;
        payload.resumeFileName = resumeFile.name;
      }
      // No new PDF: send no resume fields at all. resumeType "generated" makes the server
      // permanently delete the PDF uploaded earlier, and the candidate can no longer apply.

      // Full-form save: guard with the revision the form was filled from.
      const res = await patchProfile(payload, formRevisionRef.current);

      setProfile(res.data);
      syncResumeFormFromProfile(res.data, resumeForm);
      setResumeRead((read) => (read.status === "reading" ? read : { status: "idle" }));
      setProfileConflict(false);
      if (resumeFile) {
        setResumeMeta((prev) => ({
          resumeType: "uploaded",
          resumeUrl: payload.resumeUrl as string,
          resumeFileId: payload.resumeFileId as string,
          fileName: resumeFile.name,
          resumeId: prev?.resumeId,
        }));
      }
      setResumeFile(null);
      void refreshDashboard().catch(() => {}); // completion score is recomputed server-side on save
      setResumeNotice(
        resumeFile
          ? "Profile and resume PDF saved."
          : "Profile saved.",
      );
      void refreshResumeMeta();
    } catch (err) {
      const message = err instanceof Error ? err.message : "We couldn't save your profile.";
      setSaveError(message);
      setProfileConflict(err instanceof ApiClientError && err.code === "PROFILE_VERSION_CONFLICT");
    } finally {
      setResumeSaving(false);
    }
  };

  // One pick does both jobs: the PDF fills the empty fields now and is uploaded on Save.
  const handleResumePick = async (file: File) => {
    try {
      validateUploadFile(file, "resumes");
    } catch (err) {
      setResumeRead({ status: "error", message: err instanceof Error ? err.message : "Please choose a PDF file." });
      return;
    }

    setResumeFile(file);
    setResumeNotice("");
    if (!RESUME_AUTOFILL_ON) {
      setResumeRead({ status: "idle" });
      return;
    }
    setResumeRead({ status: "reading" });
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await apiPost<{ data?: { fields?: AutofillFields } }>(`${DIRECT_API_BASE}/resumes/autofill`, body, {
        auth: true,
        timeoutMs: AUTOFILL_TIMEOUT_MS,
      });
      const fields = res.data?.fields ?? {};
      const latest = latestFormRef.current;
      const merged = mergeResumeFields(latest.form, fields, latest.filled);
      setResumeForm(merged.form);
      setFilledFromResume(merged.filled);
      setFormVersion((version) => version + 1);
      setResumeRead({
        status: "done",
        message: !Object.keys(fields).length
          ? "We could not read any details from this PDF. Check that it is your resume, or fill in the form below."
          : !Object.keys(merged.filled).length
            ? "Your form already has everything we found in this resume."
            : undefined,
      });
    } catch (err) {
      const status = err instanceof ApiClientError ? err.status : undefined;
      const reason =
        status === 429
          ? "You have used all your resume reads for today. Please fill in the form yourself."
          : [400, 401, 413, 503].includes(status)
            ? (err as Error).message
            : "We couldn't read your resume just now. Please fill in the form yourself.";
      setResumeRead({ status: "error", message: `${reason} Your PDF is still selected and uploads when you press Save.` });
    }
  };

  // One Preview edit sends only that field: the Profile form can hold values the candidate has not
  // checked yet (a resume fill, for example), and those wait for its own Save button.
  const previewSaveRef = useRef<Promise<unknown>>(Promise.resolve());
  const savePreviewField = (field: PreviewField, value: string | string[]): Promise<string> => {
    const save = async () => {
      setResumeNotice("");
      const isPreference = field === "preferredRole" || field === "preferredLocation" || field === "workModes";
      try {
        const latest = queryClient.getQueryData(profileQueryOptions.queryKey) ?? profile;
        const res = await patchProfile(isPreference ? { preferences: { [field]: value } } : { [field]: value }, latest?.profileRevision);
        setProfile(res.data);
        const next = profileToForm(res.data);
        const takeField = (form: ProfileForm): ProfileForm =>
          isPreference
            ? { ...form, preferences: { ...form.preferences, [field]: next.preferences[field] } }
            : field === "experienceStatus" && next.experienceStatus === "fresher"
              ? // The server drops past jobs for a fresher.
                { ...form, experienceStatus: next.experienceStatus, experience: next.experience, experienceDetails: next.experienceDetails }
              : { ...form, [field]: next[field] };
        setSavedForm(takeField);
        setResumeForm(takeField);
        setFormVersion((version) => version + 1);
        void refreshDashboard().catch(() => {});
        setResumeNotice("Saved.");
        return "";
      } catch (err) {
        if (err instanceof ApiClientError && err.code === "PROFILE_VERSION_CONFLICT") {
          await queryClient.invalidateQueries({ queryKey: candidateKeys.profile });
          return "Your profile was changed in another tab or phone. We loaded the latest one. Press Save again to keep this change.";
        }
        return err instanceof Error ? err.message : "We couldn't save this. Please try again.";
      }
    };
    // One at a time: each save needs the profile revision the one before it returned.
    const result = previewSaveRef.current.then(save);
    previewSaveRef.current = result;
    return result;
  };

  const displayedProfilePhotoUrl = profilePhotoPreviewUrl || profilePhotoUrl;

  const handleProfilePhotoSelect = async (file?: File) => {
    if (!file) return;

    if (profilePhotoPreviewObjectUrlRef.current) {
      URL.revokeObjectURL(profilePhotoPreviewObjectUrlRef.current);
    }

    const previewUrl = URL.createObjectURL(file);
    profilePhotoPreviewObjectUrlRef.current = previewUrl;
    setProfilePhotoPreviewUrl(previewUrl);
    await uploadProfilePhoto(file);
  };

  const downloadResumePdf = async () => {
    setResumeDownloading(true);
    setError("");
    try {
      const session = getSession();
      if (!session?.accessToken) throw new Error("Not authenticated");

        const resumeMeta = await apiGet<{
          success?: boolean;
          data?: {
            resumeId?: string;
            resumeType?: "uploaded" | "generated";
            resumeUrl?: string;
          };
        }>("/resumes/mine", true);

        if (resumeMeta?.data?.resumeType === "uploaded") {
          if (!resumeMeta.data.resumeUrl) {
            throw new Error("Resume URL is missing");
          }

          window.open(resumeMeta.data.resumeUrl, "_blank", "noopener,noreferrer");
          return;
        }

        if (!resumeMeta?.data?.resumeId) {
          throw new Error("Resume record is missing");
        }

        const res = await fetch(`${API_BASE}/resume/download/${resumeMeta.data.resumeId}`, {
          method: "GET",
          credentials: "include",
          headers: { Authorization: `Bearer ${session.accessToken}` },
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        const message =
          payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
            ? payload.message
            : "Failed to download resume";
        throw new Error(message);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(profile?.fullName || "Resume").replace(/\s+/g, "_")}_RecruitKr.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download resume");
    } finally {
      setResumeDownloading(false);
    }
  };

  const uploadProfilePhoto = async (file: File) => {
    setError("");
    setProfilePhotoLoading(true);
    try {
      const asset = await uploadFile(file, "profiles");
      const res = await patchProfile({
          profilePhotoUrl: asset.url,
          profilePhotoFileId: asset.fileId,
        });
      setProfile(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload photo");
    } finally {
      setProfilePhotoLoading(false);
    }
  };

  const removeProfilePhoto = async () => {
    setError("");
    setProfilePhotoLoading(true);
    try {
      const res = await patchProfile({
          // No profilePhotoFileId: the server rejects "" and clears the stored id itself.
          profilePhotoUrl: "",
        });
      setProfile(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove photo");
    } finally {
      setProfilePhotoLoading(false);
    }
  };

  const uploadCertificate = async (file: File, title: string) => {
    setCertificateUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (title.trim()) fd.append("title", title.trim());
      await apiPost("/users/candidate/certificates", fd, true);
      await loadCertificates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload certificate");
    } finally {
      setCertificateUploading(false);
    }
  };

  const downloadCertificate = async (certificateUrl: string | undefined, fileName: string) => {
    setError("");
    try {
      const a = document.createElement("a");
      if (!certificateUrl) throw new Error("Certificate URL not found");
      a.href = certificateUrl;
      a.download = fileName || "certificate";
      a.target = "_blank";
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download certificate");
    }
  };

  const deleteCertificate = async (certificateId: string) => {
    setError("");
    try {
      await apiDelete(`/users/candidate/certificates/${certificateId}`, true);
      await loadCertificates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete certificate");
    }
  };

  // The page is part of the query key: changing it fetches (or reads the cached) page.
  const goToJobsPage = (page: number) => {
    if (page < 1 || jobsLoadingMore) return;
    setCurrentJobsPage(page);
    scrollToTop();
  };

  // The cache keys carry no user id: the next person to sign in on this browser must not see this profile.
  useEffect(() => () => queryClient.removeQueries({ queryKey: candidateKeys.all }), [queryClient]);

  const logout = async () => {
    try {
      await apiPost("/auth/logout", { refreshToken: getSession()?.refreshToken });
    } catch {
      // No-op
    }
    clearSession();
    setSessionState(null);
    // replace so Back after logout can't re-enter the dashboard.
    navigate("/login", { replace: true });
  };

  // Every tab shares one scrolling area, which would otherwise keep the last tab's position.
  const scrollToTop = () => document.getElementById("main")?.scrollTo(0, 0);
  const goToTab = (next: DashboardTab) => {
    setTab(next);
    scrollToTop();
  };

  const openChat = (applicationId?: string | null) => {
    setChatApplicationId(applicationId ?? null);
    setTab("messages");
  };

  if (!sessionState?.accessToken || loading) {
    return (
      <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8" aria-busy="true" aria-label="Loading dashboard">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="skeleton h-5 w-40 rounded-lg" />
            <div className="skeleton h-3 w-56 rounded-lg" />
          </div>
          <div className="skeleton h-9 w-9 rounded-xl" />
        </div>
        {/* Hero */}
        <div className="skeleton mb-6 h-40 w-full rounded-3xl" />
        {/* Stat cards */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton h-24 w-full rounded-2xl" />
          ))}
        </div>
        {/* List rows */}
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-20 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  // Candidate destinations: overview, find jobs, applied jobs (read details +
  // chat), chat, profile and card.
  const candidateTabs: DashboardNavItem<typeof tab>[] = [
    { key: "overview", label: "Home", icon: House },
    { key: "jobs", label: "Find Jobs", shortLabel: "Jobs", icon: BriefcaseBusiness },
    { key: "applications", label: "Applied Jobs", shortLabel: "Applied", icon: FileText },
    { key: "messages", label: "My Chat", shortLabel: "Chat", icon: MessageSquare },
    { key: "profile", label: "Profile", icon: Pencil },
    { key: "preview", label: "Preview", icon: UserCircle2 },
  ];

  return (
    <DashboardLayout
      eyebrow="Candidate"
      title={TAB_TITLES[tab]}
      navItems={candidateTabs}
      activeKey={tab}
      onSelect={goToTab}
      onLogout={logout}
      onMessagesClick={() => openChat()}
      showMessagesShortcut={false}
      userLabel={profile?.fullName || sessionState?.user.email}
      headerExtra={
        <span
          className={`hidden rounded-full border px-3 py-1 text-xs font-semibold sm:inline-flex ${LIVE_STATUS_META[loadErrorMessage ? "degraded" : liveStatus].className}`}
        >
          {LIVE_STATUS_META[loadErrorMessage ? "degraded" : liveStatus].label}
        </span>
      }
    >
        {/* Only loading failures live here, with a way to retry; action errors are
            shown next to the control that failed (or as a dismissible toast). */}
        {loadErrorMessage && (
          <div
            role="alert"
            className="mb-4 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between"
          >
            <p>We couldn&apos;t load part of your dashboard. {loadErrorMessage}</p>
            <button
              type="button"
              onClick={() => void queryClient.refetchQueries({ queryKey: candidateKeys.all, type: "active" })}
              className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {tab === "overview" && (
          <CandidateHomeTab
            // Greet by first name, never by email address (audit P2-7).
            firstName={profile?.fullName?.trim().split(/\s+/)[0] ?? ""}
            recruitkrId={profile?.recruitkrId}
            completion={dashboard?.completion}
            hasUploadedResume={resumeMeta?.resumeType === "uploaded"}
            ready={resumeQuery.data !== undefined && applicationsQuery.data !== undefined}
            applications={applications}
            stats={dashboard?.stats}
            preferences={profile?.preferences ?? {}}
            onSelectField={focusProfileField}
            onOpenProfile={() => goToTab("profile")}
            onBrowseJobs={() => {
              setJobFilters((prev) => ({ ...prev, sort: "match" }));
              goToTab("jobs");
            }}
            onOpenApplications={(applicationId) => {
              if (applicationId) setExpandedApplicationId(applicationId);
              goToTab("applications");
            }}
            onOpenChat={() => openChat()}
          />
        )}

        {tab === "jobs" && (
          <CandidateJobsTab
            jobs={jobs}
            meta={jobsMeta}
            loading={jobsQuery.isPending}
            page={currentJobsPage}
            pageLoading={jobsLoadingMore}
            onPage={goToJobsPage}
            filters={jobFilters}
            setFilters={setJobFilters}
            preferences={{ ...profile?.preferences, skills: profile?.skills }}
            applyingJobId={applyLoadingJobId}
            onApply={(job) => {
              setApplyError("");
              setReviewJob(job);
            }}
            onCompleteProfile={() => openProfileGate(jobsMeta?.applyGate)}
          />
        )}

        {tab === "applications" && (
          <CandidateAppliedTab
            applications={applications}
            loading={applicationsQuery.isPending}
            failed={applicationsQuery.isError}
            expandedId={expandedApplicationId}
            onExpand={setExpandedApplicationId}
            onMessage={openChat}
            onBrowseJobs={() => goToTab("jobs")}
          />
        )}

        {tab === "messages" && (
          <Messages
            embedded
            preferApplicationId={chatApplicationId}
            loginRedirect="/dashboard/candidate"
            className="h-full min-h-0 w-full flex-1"
            emptyState={
              <EmptyState
                title="No chats yet"
                action={<button type="button" onClick={() => goToTab("jobs")} className={primaryButtonClass}>Find jobs</button>}
              >
                When you apply for a job, a chat with the employer opens here.
              </EmptyState>
            }
          />
        )}



        {tab === "preview" && (
          <CandidatePreviewTab
            profile={profile}
            email={sessionState?.user.email ?? ""}
            photoUrl={displayedProfilePhotoUrl}
            photoSaving={profilePhotoLoading}
            onPickPhoto={(file) => void handleProfilePhotoSelect(file)}
            resumeName={resumeMeta?.resumeType === "uploaded" ? resumeMeta.fileName || "Uploaded resume" : null}
            onOpenResume={() => void downloadResumePdf()}
            notice={resumeNotice}
            onSaveField={savePreviewField}
            onUnseenError={setError}
            onSelectField={focusProfileField}
          />
        )}

        {tab === "profile" && (
          <CandidateProfileTab
            form={resumeForm}
            setForm={setResumeForm}
            formVersion={formVersion}
            completion={liveCompletion}
            filled={filledFromResume}
            dirty={formDirty}
            saving={resumeSaving}
            saveError={saveError}
            conflict={profileConflict}
            notice={resumeNotice}
            onSave={() => void saveResume()}
            onReload={() => void reloadProfileForm().catch(() => setSaveError("We couldn't reload your profile. Please refresh the page."))}
            resumeFile={resumeFile}
            uploadedResumeName={resumeMeta?.resumeType === "uploaded" ? resumeMeta.fileName || "Uploaded resume" : null}
            hasSavedResume={Boolean(resumeMeta)}
            resumeRead={resumeRead}
            onPickResume={(file) => void handleResumePick(file)}
            onClearResume={() => {
              setResumeFile(null);
              setResumeRead({ status: "idle" });
            }}
            onDownload={() => void downloadResumePdf()}
            downloading={resumeDownloading}
            photoUrl={profilePhotoUrl}
            photoLoading={profilePhotoLoading}
            onPickPhoto={(file) => void uploadProfilePhoto(file)}
            onRemovePhoto={() => void removeProfilePhoto()}
            certificates={certificates}
            certificateUploading={certificateUploading}
            onPickCertificate={(file) => void uploadCertificate(file, window.prompt("Certificate title (optional)") || "")}
            onDownloadCertificate={(certificate) => void downloadCertificate(certificate.url, certificate.fileName)}
            onDeleteCertificate={(id) => void deleteCertificate(id)}
            onVideosChanged={() => {
              void queryClient.invalidateQueries({ queryKey: candidateKeys.profile });
              void refreshDashboard();
            }}
            onSelectField={focusProfileField}
            onBrowseJobs={() => goToTab("jobs")}
          />
        )}

        <ApplyReviewDialog
          job={reviewJob}
          snapshot={{
            fullName: profile?.fullName || "",
            phone: profile?.phone ? `+91 ${profile.phone}` : "",
            email: sessionState?.user.email || "",
            skills: profile?.skills || [],
            resumeLabel: `Uploaded${resumeMeta?.fileName ? `: ${resumeMeta.fileName}` : ""}`,
            hasUploadedResume: resumeMeta?.resumeType === "uploaded",
          }}
          submitting={Boolean(applyLoadingJobId)}
          error={applyError}
          onSubmit={({ note }) => {
            if (reviewJob) void applyToJob(reviewJob, note);
          }}
          onClose={() => {
            setReviewJob(null);
            setApplyError("");
          }}
          onEditProfile={() => {
            setReviewJob(null);
            setTab("profile");
          }}
          onPreviewResume={() => void downloadResumePdf()}
          onUploadResume={() => {
            setReviewJob(null);
            focusProfileField("resume");
          }}
        />
    </DashboardLayout>
  );
};

export default CandidateDashboard;
