import { StatusCodes } from 'http-status-codes';
import mongoose from 'mongoose';

import { env } from '../config/env.js';
import { Application } from '../models/Application.js';
import { CandidateFile } from '../models/CandidateFile.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { ClientProfile } from '../models/ClientProfile.js';
import { JobRequirement } from '../models/JobRequirement.js';
import { Resume } from '../models/Resume.js';
import { User } from '../models/User.js';
import { refreshProfileCompletion } from '../services/candidateProfile.service.js';
import {
  filterSortPaginateJobs,
  getActiveNormalizedJobs,
  invalidateJobsCache,
} from '../services/jobSearch.service.js';
import {
  buildCandidateSnapshot,
  ensureConversationForApplication,
} from '../services/conversation.service.js';
import { publishLiveUpdate } from '../services/liveUpdate.service.js';
import {
  buildGeneratedResumeData,
  buildResumeProfile,
  generateResumePdfBuffer,
  generateStructuredResumePdfBuffer,
} from '../services/resume.service.js';
import {
  deleteJobFromSolr,
  indexJob,
  isSolrConfigured,
  pingSolr,
  searchJobsViaSolr,
} from '../services/solr.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const LEGACY_STATUS_MAP = {
  pending: 'applied',
  applied: 'applied',
  reviewing: 'under-review',
  reviewed: 'under-review',
  shortlisted: 'screening',
  screening: 'screening',
  interview: 'interview',
  offered: 'offer',
  offer: 'offer',
  hired: 'hired',
  rejected: 'rejected',
};

const normalizeJobKey = (value) => String(value || '').trim().toLowerCase();

const mapLegacyStatus = (status) => LEGACY_STATUS_MAP[String(status || '').trim().toLowerCase()] || 'applied';

const getObjectIdTimestamp = (value) => {
  if (value && typeof value.getTimestamp === 'function') {
    return value.getTimestamp();
  }

  try {
    return new mongoose.Types.ObjectId(String(value)).getTimestamp();
  } catch {
    return new Date();
  }
};

const toISOStringSafe = (value, fallback) => {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
};

const parseFlexibleScheduledAt = (dateValue, timeValue) => {
  const dateText = String(dateValue || '').trim();
  const timeText = String(timeValue || '').trim();
  if (!dateText) return undefined;

  if (!timeText) {
    const directDate = new Date(dateText);
    return Number.isNaN(directDate.getTime()) ? undefined : directDate;
  }

  const directDateTime = new Date(`${dateText} ${timeText}`);
  if (!Number.isNaN(directDateTime.getTime())) {
    return directDateTime;
  }

  const dateMatch = dateText.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  const timeMatch = timeText.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!dateMatch || !timeMatch) return undefined;

  const day = Number(dateMatch[1]);
  const monthIndex = Number(dateMatch[2]) - 1;
  const year = Number(dateMatch[3]);
  let hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const meridiem = timeMatch[3].toUpperCase();

  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;

  const composed = new Date(year, monthIndex, day, hour, minute, 0, 0);
  return Number.isNaN(composed.getTime()) ? undefined : composed;
};

const normalizeInterviewMode = (value) => {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === 'google meet' || normalized === 'gmeet' || normalized === 'meet') {
    return 'google-meet';
  }
  if (normalized === 'video call' || normalized === 'video') return 'video';
  if (normalized === 'phone call' || normalized === 'phone') return 'phone';
  if (normalized === 'on-site' || normalized === 'onsite') return 'onsite';
  if (normalized === 'zoom') return 'zoom';
  if (normalized === 'other') return 'other';
  return normalized;
};

const buildLegacyTimeline = (legacyApplication, fallbackCreatedAt, mappedStatus, statusNote) => {
  if (Array.isArray(legacyApplication.timeline) && legacyApplication.timeline.length > 0) {
    return legacyApplication.timeline.map((item) => ({
      status: mapLegacyStatus(item?.status),
      note: item?.note || '',
      changedByRole: item?.changedByRole || 'system',
      changedAt: toISOStringSafe(item?.changedAt, fallbackCreatedAt),
    }));
  }

  return [
    {
      status: 'applied',
      note: 'Application submitted successfully.',
      changedByRole: 'candidate',
      changedAt: fallbackCreatedAt,
    },
    ...(mappedStatus !== 'applied' || statusNote
      ? [
          {
            status: mappedStatus,
            note: statusNote || '',
            changedByRole: 'system',
            changedAt: toISOStringSafe(
              legacyApplication.updatedAt || legacyApplication.statusUpdatedAt,
              fallbackCreatedAt,
            ),
          },
        ]
      : []),
  ];
};

const transformLegacyApplication = (legacyApplication, jobsByKey = new Map()) => {
  const createdAt = toISOStringSafe(
    legacyApplication.createdAt || legacyApplication.submittedAt || getObjectIdTimestamp(legacyApplication._id),
    new Date().toISOString(),
  );
  const status = mapLegacyStatus(legacyApplication.status);
  const statusNote = deriveStatusNoteFromRecord(legacyApplication);
  const jobTitle = String(legacyApplication.jobTitle || legacyApplication.appliedFor || 'Job').trim();
  const matchedJob = jobsByKey.get(normalizeJobKey(jobTitle));
  const experienceLabel = String(legacyApplication.experience?.[0]?.jobProfile || '').toLowerCase();

  return {
    _id: String(legacyApplication._id),
    fullName: legacyApplication.fullName || '',
    status,
    createdAt,
    statusNote,
    statusUpdatedAt: toISOStringSafe(
      legacyApplication.statusUpdatedAt || legacyApplication.updatedAt,
      createdAt,
    ),
    interviewDetails: deriveInterviewDetailsFromRecord(legacyApplication),
    timeline: buildLegacyTimeline(legacyApplication, createdAt, status, statusNote),
    jobId: matchedJob
      ? {
          _id: String(matchedJob._id),
          jobTitle: matchedJob.jobTitle,
        }
      : {
          jobTitle,
        },
    candidateId: {
      email: legacyApplication.email || '',
      mobile: legacyApplication.phone || '',
    },
    candidateProfile: {
      fullName: legacyApplication.fullName || '',
      highestQualification: legacyApplication.qualification || '',
      experienceStatus: experienceLabel.includes('experience') ? 'experienced' : 'fresher',
      preferences: {
        preferredRole: legacyApplication.jobTitle || legacyApplication.appliedFor || '',
        preferredLocation: legacyApplication.currentCity || '',
      },
      summary: legacyApplication.notes || '',
    },
    resume: legacyApplication.resumeData || legacyApplication.resumePath
      ? {
          _id: String(legacyApplication._id),
          fileName:
            String(legacyApplication.resumePath || '').split(/[\\/]/).pop() ||
            `${(legacyApplication.fullName || 'candidate').replace(/\s+/g, '_')}_resume.pdf`,
          mimeType: 'application/pdf',
          source: legacyApplication.hasCustomResume ? 'uploaded' : 'generated',
          updatedAt: toISOStringSafe(legacyApplication.updatedAt, createdAt),
        }
      : undefined,
    isLegacy: true,
  };
};

const getLegacyResumeBuffer = (resumeData) => {
  if (!resumeData) return null;
  if (Buffer.isBuffer(resumeData)) return resumeData;
  if (resumeData?.buffer && Buffer.isBuffer(resumeData.buffer)) return resumeData.buffer;
  if (typeof resumeData?.value === 'function') {
    const value = resumeData.value(true);
    if (Buffer.isBuffer(value)) return value;
  }
  if (resumeData?.$binary?.base64) {
    return Buffer.from(resumeData.$binary.base64, 'base64');
  }
  if (resumeData?.base64) {
    return Buffer.from(resumeData.base64, 'base64');
  }
  return null;
};

const PUBLIC_JOB_COLLECTIONS = ['jobs', 'openings'];

const getSourceCollectionLabel = (sourceCollection) => {
  if (sourceCollection === 'openings') return 'RecruitKr Hiring';
  if (sourceCollection === 'jobs') return 'Imported Hiring';
  return 'Client Requirement';
};

const resolveJobOwnerId = (job, sourceCollection) => {
  if (!job) return '';

  if (!sourceCollection || sourceCollection === 'jobRequirements') {
    return String(job.clientId || '').trim();
  }

  const ownerCandidate = [
    job.clientId,
    job.ownerId,
    job.createdBy,
    job.postedBy,
    // The Business OS CRM writes snake_case owner fields into `jobs`.
    job.created_by,
    job.posted_by,
  ].find((value) => mongoose.isValidObjectId(String(value || '').trim()));

  return ownerCandidate ? String(ownerCandidate).trim() : '';
};

const resolveJobOwnerRole = ({ sourceCollection, ownerId, ownerRole }) => {
  if (ownerRole) return ownerRole;
  if (!ownerId) return sourceCollection === 'openings' ? 'admin' : 'client';
  return sourceCollection === 'openings' ? 'admin' : 'client';
};

const findExternalJobById = async (jobId) => {
  for (const collectionName of PUBLIC_JOB_COLLECTIONS) {
    const doc = await JobRequirement.db.collection(collectionName).findOne({
      _id: new mongoose.Types.ObjectId(jobId),
    });
    if (doc) {
      return { collectionName, job: doc };
    }
  }

  return null;
};

const normalizeApplicationJobRef = (application) => {
  if (application?.jobId && typeof application.jobId === 'object') {
    return {
      _id: String(application.jobId._id),
      jobTitle: application.jobId.jobTitle || application.jobId.title || application.appliedFor || 'Job',
      jobLocation: application.jobId.jobLocation || application.jobId.location || 'Location not shared',
      employmentType: application.jobId.employmentType || application.jobId.type || 'Employment type pending',
      sourceCollection: 'jobRequirements',
      sourceLabel: getSourceCollectionLabel('jobRequirements'),
    };
  }

  if (application?.sourceJobId || application?.sourceJobSnapshot?.jobTitle) {
    return {
      _id: application.sourceJobId || undefined,
      jobTitle: application.sourceJobSnapshot?.jobTitle || application.appliedFor || 'Job',
      jobLocation: application.sourceJobSnapshot?.jobLocation || 'Location not shared',
      employmentType: application.sourceJobSnapshot?.employmentType || 'Employment type pending',
      sourceCollection: application.sourceCollection || undefined,
      sourceLabel: getSourceCollectionLabel(application.sourceCollection),
    };
  }

  return application?.jobId;
};

const normalizeApplicationResponse = (application) => {
  const base = typeof application.toObject === 'function' ? application.toObject() : application;
  const interviewDetails = deriveInterviewDetailsFromRecord(base);
  const statusNote = deriveStatusNoteFromRecord(base);
  return {
    ...base,
    statusNote,
    interviewDetails,
    jobId: normalizeApplicationJobRef(base),
  };
};

const buildApplicationOwnerQuery = (user) => ({
  _id: { $exists: true },
  clientId: user.id,
});

const findOwnedApplication = (applicationId, user) =>
  Application.findOne({
    ...buildApplicationOwnerQuery(user),
    _id: applicationId,
  });

const getClientJobsMap = async (clientId) => {
  const jobs = await JobRequirement.find({ clientId, sourceCollection: { $exists: false } })
    .select('_id jobTitle')
    .lean();
  return new Map(jobs.map((job) => [normalizeJobKey(job.jobTitle), job]));
};

export const fetchLegacyApplicationsForClient = async (clientId) => {
  const jobsByKey = await getClientJobsMap(clientId);
  if (jobsByKey.size === 0) {
    return [];
  }

  const legacyDocs = await Application.collection
    .find({
      $or: [
        { clientId: { $exists: false } },
        { clientId: null },
      ],
    })
    .toArray();

  return legacyDocs
    .filter((doc) => {
      const titleKey = normalizeJobKey(doc?.jobTitle || doc?.appliedFor);
      return titleKey && jobsByKey.has(titleKey);
    })
    .map((doc) => transformLegacyApplication(doc, jobsByKey))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
};

export const findLegacyApplicationForClient = async (clientId, applicationId) => {
  const jobsByKey = await getClientJobsMap(clientId);
  if (jobsByKey.size === 0) return null;

  const legacyDoc = await Application.collection.findOne({ _id: new mongoose.Types.ObjectId(applicationId) });
  if (!legacyDoc) return null;

  const titleKey = normalizeJobKey(legacyDoc.jobTitle || legacyDoc.appliedFor);
  if (!titleKey || !jobsByKey.has(titleKey)) {
    return null;
  }

  return transformLegacyApplication(legacyDoc, jobsByKey);
};

const sanitizeInterviewDetails = (details, fallbackPayload = {}) => {
  const mergedDetails = {
    ...(details || {}),
    ...(fallbackPayload.interviewMode
      ? { mode: normalizeInterviewMode(fallbackPayload.interviewMode) }
      : {}),
    ...(fallbackPayload.interviewLocation
      ? { locationText: String(fallbackPayload.interviewLocation).trim() }
      : {}),
    ...(fallbackPayload.googleMapLocation
      ? { googleMapsUrl: String(fallbackPayload.googleMapLocation).trim() }
      : {}),
    ...(fallbackPayload.contactPerson
      ? { contactPerson: String(fallbackPayload.contactPerson).trim() }
      : {}),
    ...(fallbackPayload.contactEmail
      ? { contactEmail: String(fallbackPayload.contactEmail).trim() }
      : {}),
    ...(fallbackPayload.contactPhone
      ? { contactPhone: String(fallbackPayload.contactPhone).trim() }
      : {}),
    ...(fallbackPayload.reportingNotes
      ? { reportingNotes: String(fallbackPayload.reportingNotes).trim() }
      : {}),
    ...(fallbackPayload.documentsRequired
      ? { documentsRequired: String(fallbackPayload.documentsRequired).trim() }
      : {}),
    ...(fallbackPayload.additionalInstructions
      ? { additionalInstructions: String(fallbackPayload.additionalInstructions).trim() }
      : {}),
  };

  const derivedScheduledAt =
    mergedDetails.scheduledAt ||
    parseFlexibleScheduledAt(fallbackPayload.interviewDate, fallbackPayload.interviewTime);

  if (!Object.keys(mergedDetails).length && !derivedScheduledAt) return undefined;

  const sanitized = Object.fromEntries(
    Object.entries({
      ...(derivedScheduledAt ? { scheduledAt: new Date(derivedScheduledAt) } : {}),
      ...(mergedDetails.timezone ? { timezone: mergedDetails.timezone } : {}),
      ...(mergedDetails.mode ? { mode: normalizeInterviewMode(mergedDetails.mode) } : {}),
      ...(mergedDetails.locationText ? { locationText: mergedDetails.locationText } : {}),
      ...(mergedDetails.googleMapsUrl ? { googleMapsUrl: mergedDetails.googleMapsUrl } : {}),
      ...(mergedDetails.meetingLink ? { meetingLink: mergedDetails.meetingLink } : {}),
      ...(mergedDetails.contactPerson ? { contactPerson: mergedDetails.contactPerson } : {}),
      ...(mergedDetails.contactEmail ? { contactEmail: mergedDetails.contactEmail } : {}),
      ...(mergedDetails.contactPhone ? { contactPhone: mergedDetails.contactPhone } : {}),
      ...(mergedDetails.notes ? { notes: mergedDetails.notes } : {}),
      ...(mergedDetails.reportingNotes ? { reportingNotes: mergedDetails.reportingNotes } : {}),
      ...(mergedDetails.documentsRequired ? { documentsRequired: mergedDetails.documentsRequired } : {}),
      ...(mergedDetails.additionalInstructions
        ? { additionalInstructions: mergedDetails.additionalInstructions }
        : {}),
    }).filter(([, value]) => value !== undefined && value !== ''),
  );

  return Object.keys(sanitized).length ? sanitized : undefined;
};

const deriveInterviewDetailsFromRecord = (record = {}) =>
  sanitizeInterviewDetails(record.interviewDetails, {
    interviewDate: record.interviewDate,
    interviewTime: record.interviewTime,
    interviewMode: record.interviewMode || record.mode,
    interviewLocation: record.interviewLocation || record.locationText,
    googleMapLocation: record.googleMapLocation || record.googleMapsUrl,
    contactPerson: record.contactPerson,
    contactEmail: record.contactEmail,
    contactPhone: record.contactPhone,
    reportingNotes: record.reportingNotes,
    documentsRequired: record.documentsRequired,
    additionalInstructions: record.additionalInstructions,
  });

const deriveStatusNoteFromRecord = (record = {}) =>
  String(record.statusNote || record.candidateResponse || record.clientNote || record.note || record.notes || '').trim();

/**
 * Legacy `jobs` / `openings` documents were written by the Business OS CRM
 * and by imports, and they do not share one field vocabulary. The public API
 * used to read only `job.company`, so 49 of 50 live listings came back with an
 * empty companyName (and empty description / salary / experience) even where
 * the document carried the value under another key. These pickers try every
 * spelling we have seen before giving up.
 */
const firstString = (...values) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
};

const firstNumber = (...values) => {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const parsed = Number(String(value).replace(/[^\d.]/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
};

const pickCompanyName = (job) => {
  const name = firstString(
    job.company,
    job.companyName,
    job.company_name,
    job.employer,
    job.employerName,
    job.employer_name,
    job.clientName,
    job.client_name,
    job.hiringCompany,
    job.organisation,
    job.organization,
    job.company?.name,
    job.client?.companyName,
    job.client?.name,
    job.employer?.name,
  );
  // The literal placeholder "Company" was stored on some imports.
  return /^company$/i.test(name) ? '' : name;
};

const pickDescription = (job) =>
  firstString(
    job.jobDescription,
    job.description,
    job.job_description,
    job.details,
    job.summary,
    job.about,
    Array.isArray(job.responsibilities) && job.responsibilities.length
      ? job.responsibilities.map((line) => `• ${line}`).join('\n')
      : '',
  );

/**
 * The OS stores experience_min / experience_max as numbers and saves 0 when the
 * recruiter left the box empty, so a 0 is never stated as a fact.
 */
const experienceFromYears = (min, max) => {
  const years = (n) => (n === 1 ? 'year' : 'years');
  if (min > 0 && max > min) return `${min}-${max} years`;
  if (min > 0) return min === max ? `${min} ${years(min)}` : `${min}+ years`;
  return max > 0 ? `Up to ${max} ${years(max)}` : '';
};

const pickExperience = (job) =>
  firstString(
    job.experienceRequired,
    job.experience,
    job.experience_required,
    job.exp,
    job.minExperience !== undefined && job.maxExperience !== undefined
      ? `${job.minExperience}-${job.maxExperience} years`
      : '',
    experienceFromYears(Number(job.experience_min), Number(job.experience_max)),
  );

/** `skills`, or the OS's `skills_required` when that is missing or empty. */
const pickSkills = (job) => {
  const skills = [job.skills, job.skills_required].find((list) => Array.isArray(list) && list.length) || [];
  return skills.map((skill) => String(skill).trim()).filter(Boolean);
};

/** Minimum a candidate needs to decide whether to apply. */
const MIN_COMPLETE_DESCRIPTION = 40;

const isListingComplete = ({ companyName, description }) =>
  Boolean(companyName) && String(description || '').trim().length >= MIN_COMPLETE_DESCRIPTION;

const isPastDeadline = (deadline) => {
  if (!deadline) return false;
  const ts = new Date(deadline).getTime();
  return Number.isFinite(ts) && ts < Date.now();
};

export const normalizePublicJob = (job, overrides = {}) => {
  const sourceCollection = overrides.sourceCollection || (job.sourceCollection ? String(job.sourceCollection) : 'jobRequirements');
  const ownerId = overrides.ownerId || resolveJobOwnerId(job, sourceCollection);
  const ownerRole = resolveJobOwnerRole({ sourceCollection, ownerId, ownerRole: overrides.ownerRole });
  const isLegacy = Boolean(!ownerId && (job.title || job.location || job.type));
  const isActive = isActiveStatus(overrides.status ?? job.status ?? 'active');
  const applicationDeadline = toISOStringSafe(job.applicationDeadline ?? job.deadline ?? job.lastDate, '');
  // A listing whose deadline has passed must never show a live Apply button,
  // whatever the status field says — candidates applied and never heard back.
  const expired = isPastDeadline(applicationDeadline);
  const isApplyable = !expired && (overrides.canApply ?? (Boolean(ownerId) && isActive));

  const companyName = pickCompanyName(job);
  const description = pickDescription(job);
  const minCtcLpa = firstNumber(job.minCtcLpa, job.salary?.min, job.salaryMin, job.salary_min, job.minSalary, job.ctcMin);
  const maxCtcLpa = firstNumber(job.maxCtcLpa, job.salary?.max, job.salaryMax, job.salary_max, job.maxSalary, job.ctcMax);

  return {
    _id: overrides._id || String(job._id),
    jobTitle: firstString(job.jobTitle, job.title, job.role, job.position) || 'Job Opening',
    jobLocation: firstString(job.jobLocation, job.location, job.city, job.job_location) || 'Location not shared',
    // Normalized OS fields: canonical city names, and "On-site" | "Remote" | "Hybrid".
    cities: Array.isArray(job.cities) ? job.cities.map((city) => String(city).trim()).filter(Boolean) : [],
    workMode: firstString(job.workMode, job.work_mode),
    status: String(overrides.status ?? job.status ?? 'active').trim().toLowerCase(),
    employmentType: firstString(job.employmentType, job.type, job.jobType, job.employment_type) || 'Not specified',
    minCtcLpa,
    maxCtcLpa,
    companyName,
    openings: job.openings ?? job.positions, // the OS writes `positions`
    description,
    department: firstString(job.department, job.category, job.sector, job.industry),
    experienceRequired: pickExperience(job),
    qualification: firstString(job.qualification, job.education),
    preferredIndustryBackground: job.preferredIndustryBackground || '',
    workModes: Array.isArray(job.workModes) ? job.workModes : [],
    urgencyLevel: job.urgencyLevel || '',
    requirements: Array.isArray(job.requirements) ? job.requirements : [],
    responsibilities: Array.isArray(job.responsibilities) ? job.responsibilities : [],
    skills: pickSkills(job),
    genderRequirement: job.genderRequirement || job.genderPreference || '',
    salary: job.salary || undefined,
    applicationDeadline,
    createdAt: toISOStringSafe(job.createdAt, new Date().toISOString()),
    sourceCollection,
    sourceLabel: getSourceCollectionLabel(sourceCollection),
    ownerRole,
    canApply: isApplyable,
    applyDisabledReason: isApplyable
      ? undefined
      : expired
        ? 'The application deadline for this opening has passed.'
      : !isActive
        ? 'This opening is not active right now, so new applications are paused.'
      : isLegacy
        ? 'This opening is visible from older data and cannot accept new applications yet.'
        : 'This opening is visible, but the employer account is not linked yet so applications are temporarily disabled.',
    isLegacy,
    isExpired: expired,
    isComplete: isListingComplete({ companyName, description }),
  };
};

const isActiveStatus = (status) => String(status || '').trim().toLowerCase() === 'active';

const buildJobDocumentPayload = (body, clientProfile, clientId) => {
  const companyName = clientProfile?.companyName || '';
  const contactEmail = body.contactEmail || clientProfile?.spoc?.email || '';
  const normalizedEmploymentType = body.employmentType || '';
  const normalizedJobTitle = body.jobTitle || '';
  const normalizedLocation = body.jobLocation || '';
  const normalizedExperience = body.experienceRequired || body.experience || '';
  const normalizedQualification = body.qualification || body.preferredIndustryBackground || body.department || '';
  const normalizedGender = body.genderRequirement || body.genderPreference || 'No Preference';
  const maxCtcLpa = Number(body.maxCtcLpa || 0);
  const salaryCurrency = body.salaryCurrency || body.salary?.currency || 'INR';

  return {
    ...body,
    clientId,
    title: normalizedJobTitle,
    company: companyName,
    location: normalizedLocation,
    type: normalizedEmploymentType,
    category: body.category || body.department,
    genderRequirement: normalizedGender,
    qualification: normalizedQualification,
    experience: normalizedExperience,
    fixedPrice: body.fixedPrice !== undefined ? Number(body.fixedPrice) : maxCtcLpa,
    ageRequirement: body.ageRequirement || '',
    salary: {
      min: Number(body.minCtcLpa || 0),
      max: maxCtcLpa,
      currency: salaryCurrency,
    },
    requirements: Array.isArray(body.requirements) ? body.requirements : [],
    responsibilities: Array.isArray(body.responsibilities) ? body.responsibilities : [],
    skills: Array.isArray(body.skills) ? body.skills : [],
    contactEmail,
    applicationDeadline: body.expectedJoiningDate || undefined,
  };
};

const ensureCandidateResume = async ({ candidateUser, candidateProfile }) => {
  let resume = await Resume.findOne({ candidateUserId: candidateUser._id }).lean();
  if (resume) return resume;

  await Resume.findOneAndUpdate(
    { candidateUserId: candidateUser._id },
    {
      candidateUserId: candidateUser._id,
      resumeType: 'generated',
      resumeUrl: '',
      resumeData: buildGeneratedResumeData({
        ...candidateProfile,
        name: candidateProfile?.fullName,
        fullName: candidateProfile?.fullName,
        email: candidateUser.email,
        mobile: candidateUser.mobile,
      }),
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
      runValidators: true,
    },
  );

  resume = await Resume.findOne({ candidateUserId: candidateUser._id }).lean();
  return resume;
};

export const createJob = asyncHandler(async (req, res) => {
  const clientProfile = await ClientProfile.findOne({ userId: req.user.id })
    .select('companyName spoc.email industry')
    .lean();

  const job = await JobRequirement.create({
    ...buildJobDocumentPayload(req.body, clientProfile, req.user.id),
    status: 'active',
  });
  invalidateJobsCache();
  syncJobToSolr(job);
  res.status(StatusCodes.CREATED).json({ success: true, data: job });
});

/**
 * Read and normalize every active public job across the three sources
 * (jobRequirements + the legacy `jobs` and `openings` collections), sorted
 * newest-first. This is the heavy operation; jobSearch.service caches the
 * result so it is not re-run on every request.
 */
export const loadActiveNormalizedJobs = async () => {
  // Safety caps: these three reads happen together and feed the public jobs
  // cache. Without limits a large legacy collection would be pulled fully into
  // RAM in one Promise.all — a straight OOM path on a 512MB instance.
  const JOBS_LOAD_CAP = 2000;
  const [jobRequirements, jobsCollectionDocs, openingsCollectionDocs] = await Promise.all([
    JobRequirement.find({
      status: 'active',
      clientId: { $exists: true, $ne: null },
      sourceCollection: { $exists: false },
    }).sort({ createdAt: -1 }).limit(JOBS_LOAD_CAP).lean(),
    JobRequirement.db.collection('jobs').find({}).sort({ createdAt: -1 }).limit(JOBS_LOAD_CAP).toArray(),
    JobRequirement.db.collection('openings').find({}).sort({ createdAt: -1 }).limit(JOBS_LOAD_CAP).toArray(),
  ]);

  const externalJobs = [
    ...jobsCollectionDocs.map((job) => ({ collectionName: 'jobs', job })),
    ...openingsCollectionDocs.map((job) => ({ collectionName: 'openings', job })),
  ].filter(({ job }) => isActiveStatus(job.status));

  return [
    ...jobRequirements.map((job) =>
      normalizePublicJob(job, {
        _id: String(job._id),
        ownerId: resolveJobOwnerId(job, 'jobRequirements'),
        ownerRole: 'client',
        canApply: Boolean(resolveJobOwnerId(job, 'jobRequirements')) && isActiveStatus(job.status),
        status: job.status,
      }),
    ),
    ...externalJobs.map(({ collectionName, job }) =>
      normalizePublicJob(job, {
        _id: String(job._id),
        ownerId: resolveJobOwnerId(job, collectionName),
        ownerRole: collectionName === 'openings' ? 'admin' : 'client',
        canApply: Boolean(resolveJobOwnerId(job, collectionName)) && isActiveStatus(job.status),
        sourceCollection: collectionName,
        status: job.status,
      }),
    ),
  ]
    .filter((job) => env.PUBLIC_BOARD_LEGACY_SOURCES || job.sourceCollection === 'jobs')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
};

// Push a JobRequirement (Mongoose doc or lean object) into Solr in its normalized
// public shape. Fire-and-forget: failures are logged inside the Solr service.
const syncJobToSolr = (jobDoc, sourceCollection = 'jobRequirements') => {
  if (!isSolrConfigured()) return;
  try {
    const plain = typeof jobDoc.toObject === 'function' ? jobDoc.toObject() : jobDoc;
    const normalized = normalizePublicJob(plain, {
      _id: String(plain._id),
      ownerId: resolveJobOwnerId(plain, sourceCollection),
      ownerRole: sourceCollection === 'openings' ? 'admin' : 'client',
      canApply: Boolean(resolveJobOwnerId(plain, sourceCollection)) && isActiveStatus(plain.status),
      sourceCollection,
      status: plain.status,
    });
    if (isActiveStatus(plain.status)) {
      void indexJob(normalized);
    } else {
      void deleteJobFromSolr(String(plain._id));
    }
  } catch (error) {
    console.warn('[solr] syncJobToSolr skipped:', error.message);
  }
};

/**
 * Public read endpoints are safe to cache at the CDN: the data changes a few
 * times a day and every hit used to go to MongoDB (the audit measured ~545 ms
 * per listing request with `max-age=0, must-revalidate`). Cloudflare / Vercel
 * honour s-maxage; browsers keep a short private copy. Writes call
 * invalidateJobsCache(), but the OS writes Mongo directly, so the bound is:
 * 30 s memory cache + 60 s edge + 120 s stale-while-revalidate + 30 s browser,
 * under the agreed 5 minutes for a closed job to leave the site.
 */
export const PUBLIC_CACHE_HEADER = 'public, max-age=30, s-maxage=60, stale-while-revalidate=120';

const setPublicCache = (res) => {
  res.set('Cache-Control', PUBLIC_CACHE_HEADER);
  res.set('Vary', 'Accept-Encoding');
};

export const listPublicJobs = asyncHandler(async (req, res) => {
  const { q, page = 1, limit = 10, location, type, minSalary, maxSalary, complete } = req.query;
  const onlyComplete = complete === true || complete === 'true' || complete === '1';
  setPublicCache(res);

  // Fast path: Apache Solr (when configured and healthy). The `complete`
  // filter is only used by the homepage strips and is served from the
  // in-memory Mongo cache, where the flag is always current.
  if (!onlyComplete && isSolrConfigured() && (await pingSolr())) {
    try {
      const { jobs, total } = await searchJobsViaSolr({ q, location, type, minSalary, maxSalary, page, limit });
      const currentPage = Math.max(1, Number(page));
      const pageLimit = Math.max(1, Number(limit));
      return res.json({
        success: true,
        data: jobs,
        meta: {
          page: currentPage,
          limit: pageLimit,
          total,
          totalPages: Math.ceil(total / pageLimit) || 1,
        },
        source: 'solr',
      });
    } catch (error) {
      console.warn('[solr] search failed, falling back to MongoDB:', error.message);
    }
  }

  // Fallback path: cached MongoDB normalization + in-memory filter/paginate.
  const allJobs = await getActiveNormalizedJobs(loadActiveNormalizedJobs);
  // Expired listings are dropped from the public board entirely; the detail
  // page still resolves them (with Apply disabled) so old links don't 404.
  const jobs = allJobs.filter((job) => !job.isExpired && (!onlyComplete || job.isComplete));
  const { data, meta } = filterSortPaginateJobs(jobs, { q, location, type, minSalary, maxSalary, page, limit });
  res.json({ success: true, data, meta, source: 'mongo' });
});

/**
 * GET /api/v1/jobs/for-me — the candidate dashboard's job feed (audit P1-2, §4.3).
 *
 * Separate from the public GET /jobs because that response is CDN-cached
 * (s-maxage=300): per-candidate flags on it could be served to someone else.
 * Each row gets `canApply` + `blockReason` for THIS candidate, and
 * `excludeApplied=true` drops applied jobs BEFORE paginating, so `meta.total`
 * and the page contents always agree.
 */
export const BLOCK_REASONS = Object.freeze({
  JOB_CLOSED: 'JOB_CLOSED',
  ALREADY_APPLIED: 'ALREADY_APPLIED',
  PROFILE_INCOMPLETE: 'PROFILE_INCOMPLETE',
});

export const annotateJobsForCandidate = (jobs, { appliedIds, completion }) =>
  jobs.map((job) => {
    const blockReason =
      job.canApply === false
        ? BLOCK_REASONS.JOB_CLOSED
        : appliedIds.has(String(job._id))
          ? BLOCK_REASONS.ALREADY_APPLIED
          : completion && !completion.canApply
            ? BLOCK_REASONS.PROFILE_INCOMPLETE
            : null;
    return { ...job, canApply: !blockReason, blockReason };
  });

export const listCandidateJobs = asyncHandler(async (req, res) => {
  const { q, page = 1, limit = 10, location, type, minSalary, maxSalary, excludeApplied } = req.query;
  res.set('Cache-Control', 'private, no-store');

  const [allJobs, applications, completion] = await Promise.all([
    getActiveNormalizedJobs(loadActiveNormalizedJobs),
    Application.find({ candidateId: req.user.id }).select('jobId sourceJobId').lean(),
    env.FEATURE_APPLY_GATE ? refreshProfileCompletion(req.user.id) : null,
  ]);

  const appliedIds = new Set(
    applications.map((application) => String(application.jobId || application.sourceJobId || '')).filter(Boolean),
  );
  const hideApplied = excludeApplied === 'true' || excludeApplied === '1';
  const jobs = allJobs.filter((job) => !job.isExpired && !(hideApplied && appliedIds.has(String(job._id))));
  const { data, meta } = filterSortPaginateJobs(jobs, { q, location, type, minSalary, maxSalary, page, limit });

  res.json({
    success: true,
    data: annotateJobsForCandidate(data, { appliedIds, completion }),
    meta: {
      ...meta,
      applyGate: completion
        ? {
            enabled: true,
            score: completion.score,
            threshold: completion.threshold,
            canApply: completion.canApply,
            missingRequired: completion.missingRequired,
          }
        : { enabled: false },
    },
    source: 'mongo',
  });
});

/**
 * GET /api/v1/stats — the real numbers behind the homepage.
 *
 * The hero used to say "500+ Active openings" and "100+ Trusted companies"
 * and the category cards "120+ jobs" while the board held 68 listings from a
 * handful of employers. Those were string literals in the components. This
 * endpoint derives every figure from the same normalized job list the board
 * renders, so the headline can never again disagree with what a click shows.
 */
const normalizeTypeKey = (value) => String(value || '').trim().toLowerCase();

export const getPublicStats = asyncHandler(async (_req, res) => {
  setPublicCache(res);
  const jobs = (await getActiveNormalizedJobs(loadActiveNormalizedJobs)).filter((job) => !job.isExpired);

  const companies = new Set();
  const byType = {};
  const byMode = {};
  const byLocation = {};
  let openings = 0;
  let complete = 0;

  for (const job of jobs) {
    if (job.companyName) companies.add(job.companyName.toLowerCase());
    if (job.isComplete) complete += 1;
    openings += Number.isFinite(Number(job.openings)) && Number(job.openings) > 0 ? Number(job.openings) : 1;

    const type = normalizeTypeKey(job.employmentType);
    if (type && type !== 'not specified') byType[type] = (byType[type] || 0) + 1;

    const modes = (job.workModes || []).map(normalizeTypeKey);
    if (modes.includes('remote') || /remote|work from home|wfh/.test(normalizeTypeKey(job.jobLocation))) {
      byMode.remote = (byMode.remote || 0) + 1;
    } else if (modes.includes('hybrid')) {
      byMode.hybrid = (byMode.hybrid || 0) + 1;
    } else {
      byMode['on-site'] = (byMode['on-site'] || 0) + 1;
    }

    const city = normalizeTypeKey(job.jobLocation).split(/[,/|]/)[0].trim();
    if (city && city !== 'location not shared') byLocation[city] = (byLocation[city] || 0) + 1;
  }

  res.json({
    success: true,
    data: {
      activeJobs: jobs.length,
      completeJobs: complete,
      openings,
      companies: companies.size,
      byType,
      byMode,
      byLocation,
      generatedAt: new Date().toISOString(),
    },
  });
});

export const getPublicJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;
  if (!mongoose.isValidObjectId(jobId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid job id');
  }
  setPublicCache(res);

  // Same sources as the board: a job the board doesn't list has no public page.
  const jobRequirement = env.PUBLIC_BOARD_LEGACY_SOURCES
    ? await JobRequirement.findOne({ _id: jobId, sourceCollection: { $exists: false } }).lean()
    : null;

  if (jobRequirement) {
    const job = normalizePublicJob(jobRequirement, {
      _id: String(jobRequirement._id),
      ownerId: resolveJobOwnerId(jobRequirement, 'jobRequirements'),
      ownerRole: 'client',
      canApply:
        Boolean(resolveJobOwnerId(jobRequirement, 'jobRequirements')) &&
        isActiveStatus(jobRequirement.status),
      status: jobRequirement.status,
    });
    return res.json({ success: true, data: job });
  }

  const external = await findExternalJobById(jobId);
  if (external && (env.PUBLIC_BOARD_LEGACY_SOURCES || external.collectionName === 'jobs')) {
    const { collectionName, job: externalDoc } = external;
    const job = normalizePublicJob(externalDoc, {
      _id: String(externalDoc._id),
      ownerId: resolveJobOwnerId(externalDoc, collectionName),
      ownerRole: collectionName === 'openings' ? 'admin' : 'client',
      canApply:
        Boolean(resolveJobOwnerId(externalDoc, collectionName)) &&
        isActiveStatus(externalDoc.status),
      sourceCollection: collectionName,
      status: externalDoc.status,
    });
    return res.json({ success: true, data: job });
  }

  throw new ApiError(StatusCodes.NOT_FOUND, 'Job not found');
});

export const listMyJobs = asyncHandler(async (req, res) => {
  const jobs = await JobRequirement.find({
    clientId: req.user.id,
    sourceCollection: { $exists: false },
  }).sort({ createdAt: -1 });
  res.json({ success: true, data: jobs });
});

export const updateMyJobStatus = asyncHandler(async (req, res) => {
  const { jobId } = req.params;
  if (!mongoose.isValidObjectId(jobId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid job id');
  }

  const job = await JobRequirement.findOneAndUpdate(
    { _id: jobId, clientId: req.user.id },
    { status: req.body.status },
    { new: true },
  );

  if (!job) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Job not found');
  }
  invalidateJobsCache();
  syncJobToSolr(job);
  res.json({ success: true, data: job });
});

export const updateMyJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;
  if (!mongoose.isValidObjectId(jobId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid job id');
  }

  const clientProfile = await ClientProfile.findOne({ userId: req.user.id })
    .select('companyName spoc.email industry')
    .lean();

  const payload = buildJobDocumentPayload(req.body, clientProfile, req.user.id);
  const job = await JobRequirement.findOneAndUpdate(
    { _id: jobId, clientId: req.user.id },
    payload,
    { new: true },
  );

  if (!job) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Job not found');
  }

  invalidateJobsCache();
  syncJobToSolr(job);
  res.json({ success: true, data: job });
});

export const deleteMyJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;
  if (!mongoose.isValidObjectId(jobId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid job id');
  }

  const job = await JobRequirement.findOneAndDelete({ _id: jobId, clientId: req.user.id });
  if (!job) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Job not found');
  }

  invalidateJobsCache();
  void deleteJobFromSolr(jobId);
  res.json({ success: true, data: { _id: jobId } });
});

/**
 * Apply idempotency (audit §4.4, P0-4/P0-5).
 *
 * The application document IS the claim: the unique (candidate, job) indexes
 * let exactly one concurrent insert win, and the loser's E11000 is answered
 * here instead of escaping as a 500. There is no separate in-flight state —
 * the insert is the single atomic step; the chat thread and live updates
 * after it are best-effort.
 *
 * An Idempotency-Key (client-minted, scoped per candidate) only decides how a
 * duplicate is answered: the same key within 24h replays the original 201,
 * anything else is 409 ALREADY_APPLIED. Reusing a key for a different job is
 * 409 IDEMPOTENCY_KEY_REUSED.
 */
export const IDEMPOTENCY_REPLAY_WINDOW_MS = 24 * 60 * 60 * 1000;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9:_-]{8,128}$/;

export const isDuplicateKeyError = (error) => error?.code === 11000 || error?.cause?.code === 11000;

export const resolveDuplicateApply = ({ existing, idempotencyKey, now = Date.now() }) =>
  Boolean(idempotencyKey) &&
  existing?.idempotencyKey === idempotencyKey &&
  now - new Date(existing.createdAt).getTime() <= IDEMPOTENCY_REPLAY_WINDOW_MS
    ? 'replay'
    : 'conflict';

const readIdempotencyKey = (req) => {
  const raw = req.get('Idempotency-Key');
  if (raw === undefined) return null;
  const key = String(raw).trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Idempotency-Key must be 8–128 characters of A–Z, a–z, 0–9, ":", "_" or "-"', null, {
      code: 'INVALID_IDEMPOTENCY_KEY',
    });
  }
  return key;
};

export const applyToJob = asyncHandler(async (req, res) => {
  const { jobId, note = '', declarationAccepted } = req.body;
  if (!mongoose.isValidObjectId(jobId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid job id');
  }
  const idempotencyKey = readIdempotencyKey(req);

  const answerDuplicate = (existing) => {
    if (resolveDuplicateApply({ existing, idempotencyKey }) === 'replay') {
      res.set('Idempotent-Replayed', 'true');
      return res.status(StatusCodes.CREATED).json({ success: true, data: existing });
    }
    throw new ApiError(StatusCodes.CONFLICT, 'You have already applied to this job', null, { code: 'ALREADY_APPLIED' });
  };
  const keyReused = () =>
    new ApiError(StatusCodes.CONFLICT, 'This Idempotency-Key was already used for a different job', null, {
      code: 'IDEMPOTENCY_KEY_REUSED',
    });

  if (idempotencyKey) {
    const keyOwner = await Application.findOne({ candidateId: req.user.id, idempotencyKey })
      .select('jobId sourceJobId')
      .lean();
    if (keyOwner && String(keyOwner.jobId || keyOwner.sourceJobId) !== String(jobId)) {
      throw keyReused();
    }
  }

  const primaryJob = await JobRequirement.findOne({ _id: jobId, status: 'active' })
    .select('_id clientId jobTitle jobLocation employmentType company')
    .lean();

  const externalMatch = primaryJob ? null : await findExternalJobById(jobId);
  const externalJob = externalMatch?.job || null;
  const sourceCollection = primaryJob ? 'jobRequirements' : externalMatch?.collectionName;
  const ownerId = primaryJob
    ? resolveJobOwnerId(primaryJob, 'jobRequirements')
    : resolveJobOwnerId(externalJob, sourceCollection);
  const ownerRole = primaryJob
    ? 'client'
    : resolveJobOwnerRole({ sourceCollection, ownerId, ownerRole: sourceCollection === 'openings' ? 'admin' : 'client' });

  if (!primaryJob && !externalJob) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Job not found');
  }
  if (!ownerId) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      'This job cannot accept applications right now because the employer record is missing.',
    );
  }

  const duplicateQuery = primaryJob
    ? { candidateId: req.user.id, jobId }
    : { candidateId: req.user.id, sourceCollection, sourceJobId: String(jobId) };
  // Fast path only; the unique index below is the real arbiter under concurrency.
  const exists = await Application.findOne(duplicateQuery).lean();
  if (exists) {
    return answerDuplicate(exists);
  }

  // An uploaded resume is mandatory for every application, independent of the
  // profile-completion gate below. A profile-generated resume does not count.
  const candidateResume = await Resume.findOne({ candidateUserId: req.user.id })
    .select('resumeType resumeFileId')
    .lean();
  if (candidateResume?.resumeType !== 'uploaded' || !candidateResume.resumeFileId) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Upload your resume to apply for this job', null, {
      code: 'RESUME_REQUIRED',
    });
  }

  // Authoritative profile gate (audit P0-3): re-derived from the database on
  // every request, never from anything the client sends.
  if (env.FEATURE_APPLY_GATE) {
    const completion = await refreshProfileCompletion(req.user.id);
    if (!completion.canApply) {
      throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Complete your profile to apply', null, {
        code: 'PROFILE_INCOMPLETE',
        data: {
          score: completion.score,
          threshold: completion.threshold,
          missingRequired: completion.missingRequired,
        },
      });
    }
  }

  // Consent given on the review sheet ("details are accurate; RecruitKr may share
  // them with this employer") — previously never collected (audit P2-7).
  if (declarationAccepted === true) {
    await CandidateProfile.updateOne(
      { userId: req.user.id },
      { $set: { declarationAccepted: true, representationAuthorized: true } },
    );
  }

  const [candidateUser, candidateProfile] = await Promise.all([
    User.findById(req.user.id).select('email mobile').lean(),
    CandidateProfile.findOne({ userId: req.user.id }).lean(),
  ]);

  const resume = await ensureCandidateResume({ candidateUser, candidateProfile });

  const jobTitle = primaryJob?.jobTitle || externalJob?.jobTitle || externalJob?.title || 'Job Opening';
  const jobLocation = primaryJob?.jobLocation || externalJob?.jobLocation || externalJob?.location || '';
  const employmentType =
    primaryJob?.employmentType || externalJob?.employmentType || externalJob?.type || '';
  const companyName = primaryJob?.company || externalJob?.company || '';

  let application;
  try {
    application = await Application.create({
      candidateId: req.user.id,
      clientId: ownerId,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(primaryJob ? { jobId } : {}),
      ...(!primaryJob
        ? {
            sourceCollection,
            sourceJobId: String(jobId),
            sourceJobSnapshot: {
              jobTitle,
              jobLocation,
              employmentType,
              companyName,
            },
          }
        : {}),
      fullName: candidateProfile?.fullName || '',
      email: candidateUser?.email || '',
      phone: candidateUser?.mobile || '',
      qualification: candidateProfile?.highestQualification || '',
      college: candidateProfile?.college || '',
      currentCity: candidateProfile?.city || '',
      profilePhotoUrl: candidateProfile?.profilePhotoUrl || '',
      skills: Array.isArray(candidateProfile?.skills) ? candidateProfile.skills : [],
      experienceLabel:
        candidateProfile?.experienceStatus === 'experienced' ? 'Experienced' : 'Fresher',
      preferredLocation: candidateProfile?.preferences?.preferredLocation || '',
      portfolioUrl: candidateProfile?.portfolioUrl || '',
      linkedinUrl: candidateProfile?.linkedinUrl || '',
      // experience[0].jobProfile is read as the fresher/experienced flag
      // (normalizeApplicationResponse and the legacy CRM) — keep it a label.
      experience: [
        {
          jobProfile:
            candidateProfile?.experienceStatus === 'experienced' ? 'Experienced' : 'Fresher',
        },
      ],
      resumePath: resume?.resumeType === 'uploaded' ? resume.resumeUrl || '' : 'generated',
      resumeData: undefined,
      hasCustomResume: resume?.resumeType === 'uploaded',
      submittedAt: new Date(),
      notes: note,
      appliedFor: jobTitle.trim() || undefined,
      statusUpdatedAt: new Date(),
      timeline: [
        {
          status: 'applied',
          note: 'Application submitted successfully.',
          changedByRole: 'candidate',
          changedAt: new Date(),
        },
      ],
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    // Lost the race to a concurrent request: the unique index picked the winner.
    const winner = await Application.findOne(duplicateQuery).lean();
    if (winner) return answerDuplicate(winner);
    // No application for this job, so the collision was on the key index.
    throw keyReused();
  }

  publishLiveUpdate({
    userId: req.user.id,
    role: 'candidate',
    event: 'application-created',
    payload: {
      applicationId: String(application._id),
      jobId: String(jobId),
      status: application.status,
    },
  });

  publishLiveUpdate({
    userId: String(ownerId),
    role: ownerRole,
    event: 'application-created',
    payload: {
      applicationId: String(application._id),
      jobId: String(jobId),
      status: application.status,
    },
  });

  // Automatically open the conversation + seed the system "applied" message so
  // both inboxes show the thread immediately (no manual "Start conversation").
  // Failure here must not fail the application itself.
  try {
    const snapshot = buildCandidateSnapshot({
      candidateUser,
      candidateProfile,
      resume,
      appliedFor: jobTitle,
      appliedAt: application.submittedAt,
    });
    const conversation = await ensureConversationForApplication({
      application,
      snapshot,
      jobTitle,
      companyName,
    });
    if (conversation) {
      application.conversationId = conversation._id;
    }
  } catch (error) {
    console.error('[apply] auto-conversation failed:', error);
  }

  res.status(StatusCodes.CREATED).json({ success: true, data: application });
});

export const listCandidateApplications = asyncHandler(async (req, res) => {
  const applications = await Application.find({ candidateId: req.user.id })
    .populate('jobId')
    .sort({ createdAt: -1 })
    .limit(300)
    .lean();
  res.json({ success: true, data: applications.map(normalizeApplicationResponse) });
});

export const listClientApplications = asyncHandler(async (req, res) => {
  const [applications, legacyApplications] = await Promise.all([
    Application.find(buildApplicationOwnerQuery(req.user))
      .populate('jobId')
      .populate({
        path: 'candidateId',
        select: 'email mobile',
      })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean(),
    req.user.role === 'client' ? fetchLegacyApplicationsForClient(req.user.id) : Promise.resolve([]),
  ]);

  const data = [...applications, ...legacyApplications].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  res.json({ success: true, data: data.map(normalizeApplicationResponse) });
});

export const getClientApplicationDetails = asyncHandler(async (req, res) => {
  const { applicationId } = req.params;
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid application id');
  }

  const application = await findOwnedApplication(applicationId, req.user)
    .populate('jobId')
    .populate({
      path: 'candidateId',
      select: 'email mobile',
    });

  if (!application) {
    if (req.user.role !== 'client') {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Application not found');
    }
    const legacyApplication = await findLegacyApplicationForClient(req.user.id, applicationId);
    if (!legacyApplication) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Application not found');
    }

    res.json({
      success: true,
      data: {
        application: {
          _id: legacyApplication._id,
          status: legacyApplication.status,
          createdAt: legacyApplication.createdAt,
          statusNote: legacyApplication.statusNote,
          statusUpdatedAt: legacyApplication.statusUpdatedAt,
          interviewDetails: legacyApplication.interviewDetails,
          timeline: legacyApplication.timeline,
          jobId: legacyApplication.jobId,
          candidateId: legacyApplication.candidateId,
        },
        candidateProfile: legacyApplication.candidateProfile,
        resume: legacyApplication.resume,
      },
    });
    return;
  }

  const [candidateProfile, resume] = await Promise.all([
    CandidateProfile.findOne({ userId: application.candidateId?._id || application.candidateId }),
    Resume.findOne({ candidateUserId: application.candidateId?._id || application.candidateId }).select(
      '_id resumeType resumeUrl resumeFileName updatedAt',
    ),
  ]);

  const fallbackCandidateProfile = candidateProfile || {
    fullName: application.fullName || '',
    highestQualification: application.qualification || '',
    experienceStatus:
      application.experience?.[0]?.jobProfile?.toLowerCase() === 'experienced' ? 'experienced' : 'fresher',
    preferences: {
      preferredRole: application.appliedFor || application.jobTitle || '',
      preferredLocation: application.currentCity || '',
    },
    summary: application.notes || '',
  };

  const fallbackResume =
    (resume
        ? {
            _id: String(resume._id),
          resumeId: String(resume._id),
          fileName:
            resume.resumeType === 'uploaded'
              ? String(resume.resumeFileName || '').trim() ||
                String(resume.resumeUrl || '').split(/[\\/]/).pop() ||
                'candidate_resume.pdf'
              : `${String(candidateProfile?.fullName || application.fullName || 'Resume').replace(/\s+/g, '_')}_RecruitKr.pdf`,
          mimeType: 'application/pdf',
          source: resume.resumeType || 'generated',
          resumeUrl: resume.resumeType === 'uploaded' ? resume.resumeUrl || '' : '',
          updatedAt: toISOStringSafe(resume.updatedAt, new Date().toISOString()),
        }
      : null) ||
    (application.resumePath || application.resumeData
      ? {
          _id: String(application._id),
          resumeId: '',
          fileName:
            application.hasCustomResume
              ? String(application.resumePath || '').split(/[\\/]/).pop() || 'candidate_resume.pdf'
              : `${String(application.fullName || 'Resume').replace(/\s+/g, '_')}_RecruitKr.pdf`,
          mimeType: 'application/pdf',
          source: application.hasCustomResume ? 'uploaded' : 'generated',
          resumeUrl: application.hasCustomResume ? application.resumePath || '' : '',
          updatedAt: toISOStringSafe(application.updatedAt, new Date().toISOString()),
        }
      : undefined);

  res.json({
    success: true,
    data: {
      application: normalizeApplicationResponse(application),
      candidateProfile: fallbackCandidateProfile,
      resume: fallbackResume,
    },
  });
});

export const downloadClientApplicationResume = asyncHandler(async (req, res) => {
  const { applicationId } = req.params;
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid application id');
  }

  const application = await findOwnedApplication(applicationId, req.user)
    .select('candidateId')
    .lean();

  if (!application) {
    if (req.user.role !== 'client') {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Application not found');
    }
    const legacyApplication = await findLegacyApplicationForClient(req.user.id, applicationId);
    if (!legacyApplication) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Application not found');
    }

    const rawLegacyDoc = await Application.collection.findOne({
      _id: new mongoose.Types.ObjectId(applicationId),
    });
    const legacyResumeBuffer = getLegacyResumeBuffer(rawLegacyDoc?.resumeData);
    if (!legacyResumeBuffer) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Resume not found');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${legacyApplication.resume?.fileName || 'candidate_resume.pdf'}"`,
    );
    res.send(legacyResumeBuffer);
    return;
  }

  const [resume, candidateProfile, candidateUser, certificateFiles] = await Promise.all([
    Resume.findOne({ candidateUserId: application.candidateId }).lean().exec(),
    CandidateProfile.findOne({ userId: application.candidateId }).lean().exec(),
    User.findById(application.candidateId).select('email mobile').lean().exec(),
    CandidateFile.find({ candidateUserId: application.candidateId, kind: 'certificate' })
      .select('title name createdAt')
      .sort({ createdAt: -1 })
      .lean()
      .exec(),
  ]);
  if (!resume) {
    const applicationWithResume = await Application.findById(applicationId).select('+resumeData resumePath hasCustomResume').lean();
    if (applicationWithResume?.hasCustomResume && applicationWithResume.resumePath) {
      return res.redirect(applicationWithResume.resumePath);
    }
    if (!applicationWithResume?.resumeData) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Resume not found');
    }

    const fallbackFileName =
      String(applicationWithResume.resumePath || '').split(/[\\/]/).pop() || 'candidate_resume.pdf';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fallbackFileName}"`);
    res.send(applicationWithResume.resumeData);
    return;
  }

  if (resume.resumeType === 'uploaded') {
    if (!resume.resumeUrl) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Resume URL not found');
    }

    return res.redirect(resume.resumeUrl);
  }

  // Rendered from the live profile (same projection as the candidate's own
  // download); the stored resumeData is only a fallback for orphaned resumes.
  const pdfBuffer = candidateProfile
    ? await generateResumePdfBuffer(buildResumeProfile({ profile: candidateProfile, user: candidateUser, certificateFiles }))
    : await generateStructuredResumePdfBuffer(resume.resumeData || {});

  const downloadName = `${String(candidateProfile?.fullName || 'Resume').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') || 'Resume'}_RecruitKr.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.send(pdfBuffer);
});

export const updateApplicationStatus = asyncHandler(async (req, res) => {
  const { applicationId } = req.params;
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid application id');
  }

  const existingApplication = await findOwnedApplication(applicationId, req.user);
  if (!existingApplication) {
    if (req.user.role !== 'client') {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Application not found');
    }
    const legacyApplication = await findLegacyApplicationForClient(req.user.id, applicationId);
    if (!legacyApplication) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Application not found');
    }

    const responseNote =
      req.body.note || req.body.candidateResponse || req.body.clientNote || '';
    const interviewDetails = sanitizeInterviewDetails(req.body.interviewDetails, req.body);
    const currentTimeline = Array.isArray(legacyApplication.timeline) ? legacyApplication.timeline : [];
    const legacyStatusEntry = {
      status: req.body.status,
      note: responseNote || (req.body.status === 'interview' ? 'Interview scheduled by client.' : ''),
      changedByRole: 'client',
      changedAt: new Date(),
    };

    await Application.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(applicationId) },
      {
        $set: {
          status: req.body.status,
          statusNote: responseNote,
          notes: responseNote,
          statusUpdatedAt: new Date(),
          updatedAt: new Date(),
          ...(interviewDetails ? { interviewDetails } : {}),
          timeline: [...currentTimeline, legacyStatusEntry],
        },
      },
    );

    publishLiveUpdate({
      userId: req.user.id,
      role: req.user.role,
      event: 'application-updated',
      payload: {
        applicationId,
        status: req.body.status,
      },
    });

    res.json({
      success: true,
      data: {
        ...legacyApplication,
        status: req.body.status,
        statusNote: responseNote,
        statusUpdatedAt: new Date().toISOString(),
        interviewDetails: interviewDetails || legacyApplication.interviewDetails,
        timeline: [...currentTimeline, legacyStatusEntry],
      },
    });
    return;
  }

  const responseNote =
    req.body.note || req.body.candidateResponse || req.body.clientNote || '';
  const interviewDetails = sanitizeInterviewDetails(req.body.interviewDetails, req.body);
  if (req.body.status === 'interview' && !interviewDetails && !existingApplication.interviewDetails) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Interview schedule details are required before moving an application to interview.',
    );
  }

  existingApplication.status = req.body.status;
  existingApplication.statusNote = responseNote;
  existingApplication.statusUpdatedAt = new Date();

  if (interviewDetails) {
    existingApplication.interviewDetails = interviewDetails;
  }

  existingApplication.timeline = [
    ...(existingApplication.timeline || []),
    {
      status: req.body.status,
      note: responseNote || (req.body.status === 'interview' ? 'Interview scheduled by client.' : ''),
      changedByRole: 'client',
      changedAt: new Date(),
    },
  ];

  const application = await existingApplication.save();

  publishLiveUpdate({
    userId: req.user.id,
    role: req.user.role,
    event: 'application-updated',
    payload: {
      applicationId,
      status: application.status,
    },
  });

  publishLiveUpdate({
    userId: String(existingApplication.candidateId),
    role: 'candidate',
    event: 'application-updated',
    payload: {
      applicationId,
      status: application.status,
    },
  });

  res.json({ success: true, data: application });
});
