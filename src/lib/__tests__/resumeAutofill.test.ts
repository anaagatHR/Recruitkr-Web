import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EMPTY_PROFILE_FORM, isFromResume, mergeResumeFields, type AutofillFields } from "../resumeAutofill";

const RESUME: AutofillFields = {
  fullName: "Asha Verma",
  mobile: "9876543210",
  city: "Jaipur",
  highestQualification: "B.Com",
  experienceStatus: "experienced",
  preferredRole: "Accounts Executive",
  skills: ["Tally", "GST", "Excel"],
  experience: [{ company: "Sample Traders", role: "Accountant", startDate: "2023-04", endDate: "", current: true }],
  projects: [{ name: "Stock register", description: "Built a stock register in Excel" }],
};

describe("mergeResumeFields", () => {
  it("fills every empty field and reports what it filled", () => {
    const { form, filled } = mergeResumeFields(EMPTY_PROFILE_FORM, RESUME);
    assert.equal(form.fullName, "Asha Verma");
    assert.equal(form.phone, "9876543210");
    assert.equal(form.skillsText, "Tally, GST, Excel");
    assert.equal(form.preferences.preferredRole, "Accounts Executive");
    assert.equal(form.experience[0].company, "Sample Traders");
    assert.deepEqual(Object.keys(filled).sort(), [
      "city", "experience", "experienceStatus", "fullName", "highestQualification", "phone", "preferredRole", "projects", "skillsText",
    ]);
    assert.equal(EMPTY_PROFILE_FORM.fullName, "", "input is not mutated");
    assert.equal(EMPTY_PROFILE_FORM.preferences.preferredRole, "");
  });

  it("never overwrites what the candidate typed", () => {
    const typed = {
      ...EMPTY_PROFILE_FORM,
      fullName: "Asha V",
      skillsText: "Billing",
      preferences: { ...EMPTY_PROFILE_FORM.preferences, preferredRole: "Cashier" },
      projects: [{ name: "Mine", description: "" }],
    };
    const { form, filled } = mergeResumeFields(typed, RESUME);
    assert.equal(form.fullName, "Asha V");
    assert.equal(form.skillsText, "Billing");
    assert.equal(form.preferences.preferredRole, "Cashier");
    assert.deepEqual(form.projects, typed.projects);
    assert.equal(form.phone, "9876543210");
    for (const key of ["fullName", "skillsText", "preferredRole", "projects"]) assert.ok(!(key in filled), key);
  });

  it("treats spaces, old placeholders and blank rows as empty", () => {
    const { form } = mergeResumeFields(
      {
        ...EMPTY_PROFILE_FORM,
        fullName: "  ",
        city: "Not specified",
        experience: [{ company: "", role: "", startDate: "", endDate: "", current: false }],
      },
      RESUME,
    );
    assert.equal(form.fullName, "Asha Verma");
    assert.equal(form.city, "Jaipur");
    assert.equal(form.experience.length, 1);
    assert.equal(form.experience[0].role, "Accountant");
  });

  it("does not add jobs for someone who said they are a fresher", () => {
    const { form, filled } = mergeResumeFields({ ...EMPTY_PROFILE_FORM, experienceStatus: "fresher" }, RESUME);
    assert.equal(form.experienceStatus, "fresher");
    assert.deepEqual(form.experience, []);
    assert.ok(!("experience" in filled));
  });

  it("copes with an empty reply", () => {
    for (const fields of [{}, null, undefined]) {
      const { form, filled } = mergeResumeFields(EMPTY_PROFILE_FORM, fields as AutofillFields);
      assert.deepEqual(form, EMPTY_PROFILE_FORM);
      assert.deepEqual(filled, {});
    }
  });

  it("a second resume replaces untouched values from the first, not edited ones", () => {
    const first = mergeResumeFields(EMPTY_PROFILE_FORM, RESUME);
    const edited = { ...first.form, city: "Kota" };
    const second = mergeResumeFields(edited, { fullName: "Ravi Meena", city: "Delhi" }, first.filled);
    assert.equal(second.form.fullName, "Ravi Meena");
    assert.equal(second.form.city, "Kota");
    assert.equal(second.form.phone, "9876543210");
    assert.ok(isFromResume(second.form, "phone", second.filled), "still marked, so it still gets checked");
    assert.ok(!isFromResume(second.form, "city", second.filled));
  });
});

describe("isFromResume", () => {
  it("stops marking a field once the candidate edits it", () => {
    const { form, filled } = mergeResumeFields(EMPTY_PROFILE_FORM, RESUME);
    assert.ok(isFromResume(form, "fullName", filled));
    assert.ok(isFromResume(form, "experience", filled));
    assert.ok(!isFromResume({ ...form, fullName: "Asha K Verma" }, "fullName", filled));
    assert.ok(!isFromResume(form, "referral" as "city", filled));
  });
});
