import assert from "node:assert/strict";
import { test } from "node:test";

import { applicationStep, homeStep, safeHref, upcomingInterview, type CandidateApplication } from "../candidateNextStep";

const NOW = new Date("2026-01-10T10:00:00+05:30");
const application = (over: Partial<CandidateApplication> = {}): CandidateApplication => ({
  _id: "a1",
  status: "applied",
  createdAt: "2026-01-05T10:00:00Z",
  jobId: { _id: "j1", jobTitle: "Store Assistant" },
  ...over,
});
const interview = (scheduledAt?: string, id = "a1") =>
  application({ _id: id, status: "interview", interviewDetails: scheduledAt ? { scheduledAt } : undefined });

const field = (key: string, weight: number, points: number, required = true) => ({
  key, label: key, weight, points, required, satisfied: points === weight, group: "identity" as const,
});
const ready = { score: 80, threshold: 70, canApply: true, gateEnabled: true, fields: [field("phone", 7, 7)] };
const base = { completion: ready, hasUploadedResume: true, applications: [], now: NOW };

test("an interview step only gives a time that the employer shared", () => {
  assert.match(applicationStep(interview(), NOW), /date is not shared yet/);
  assert.match(applicationStep(interview("not a date"), NOW), /date is not shared yet/);
  assert.match(applicationStep(interview("2026-01-12T11:00:00+05:30"), NOW), /12 Jan/);
  assert.match(applicationStep(interview("2026-01-09T11:00:00+05:30"), NOW), /time has passed/);
});

test("the soonest future interview wins, and past or closed ones are ignored", () => {
  const soon = interview("2026-01-11T11:00:00+05:30", "soon");
  const closed = { ...interview("2026-01-10T11:00:00+05:30", "closed"), status: "rejected" as const };
  const list = [interview("2026-01-20T11:00:00+05:30", "later"), interview("2026-01-01T11:00:00+05:30", "past"), closed, soon];
  assert.equal(upcomingInterview(list, NOW)?._id, "soon");
});

test("home shows one step: interview, resume, required item, score, then jobs", () => {
  const blocked = {
    ...ready, score: 50, canApply: false,
    fields: [field("resume", 11, 0), field("workModes", 3, 0), field("photo", 5, 0, false)],
  };
  assert.equal(homeStep({ ...base, completion: blocked, hasUploadedResume: false, applications: [interview("2026-01-11T11:00:00+05:30")] }).kind, "interview");
  assert.equal(homeStep({ ...base, completion: blocked, hasUploadedResume: false }).kind, "resume");

  const missing = homeStep({ ...base, completion: { ...blocked, fields: [field("workModes", 3, 0), field("phone", 7, 0)] } });
  assert.deepEqual([missing.kind, missing.kind === "field" && missing.field.key, missing.kind === "field" && missing.left], ["field", "workModes", 2]);

  const low = homeStep({ ...base, completion: { ...blocked, score: 67, fields: [field("photo", 5, 0, false)] } });
  assert.deepEqual(low, { kind: "score", needed: 3 });
  assert.equal(homeStep(base).kind, "jobs");
});

test("home does not claim a profile block when the server does not enforce one", () => {
  const off = { ...ready, score: 40, canApply: false, gateEnabled: false, fields: [field("phone", 7, 0)] };
  assert.equal(homeStep({ ...base, completion: off }).kind, "jobs");
  // Applying needs an uploaded resume either way.
  assert.equal(homeStep({ ...base, completion: off, hasUploadedResume: false }).kind, "resume");
});

test("only web links from an employer become links", () => {
  assert.equal(safeHref("https://meet.example.com/abc"), "https://meet.example.com/abc");
  assert.equal(safeHref("javascript:alert(1)"), "");
  assert.equal(safeHref("meet.example.com"), "");
  assert.equal(safeHref(undefined), "");
});
