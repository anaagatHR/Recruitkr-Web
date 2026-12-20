/**
 * /send-resume: the checks run before a candidate's resume is sent to the OS.
 * Run with: npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkResumeForm, cleanPhone, HEARD_FROM, MAX_RESUME_MB, PHONE_INPUT_MAX, type ResumeForm } from "../sendResume";

const file = (name: string, size = 2048) => ({ name, size });
const valid: ResumeForm = {
  name: "Asha Verma",
  phone: "98290 12345",
  role: "Telecaller",
  heardFrom: "WhatsApp",
  consent: true,
  file: file("Asha CV.pdf"),
};

describe("cleanPhone", () => {
  it("accepts the ways people type an Indian mobile", () => {
    assert.equal(cleanPhone("+91 98290 12345"), "9829012345");
    assert.equal(cleanPhone("09829012345"), "9829012345");
    assert.equal(cleanPhone("9829012345"), "9829012345");
  });
  it("lets the phone field hold the longest way people paste a number", () => {
    assert.equal(typeof PHONE_INPUT_MAX, "number");
    for (const typed of ["+91 98290 12345", "+91-98290-12345", "+91 982 901 2345", "098290 12345"]) {
      assert.equal(cleanPhone(typed.slice(0, PHONE_INPUT_MAX)), "9829012345", typed);
    }
  });
  it("refuses anything else", () => {
    assert.equal(cleanPhone("12345"), "");
    assert.equal(cleanPhone("1829012345"), "");
    assert.equal(cleanPhone(""), "");
  });
});

describe("checkResumeForm", () => {
  it("passes a complete form", () => {
    assert.equal(checkResumeForm(valid), "");
    assert.equal(checkResumeForm({ ...valid, file: file("photo.JPG") }), "");
  });
  it("names the first problem", () => {
    assert.match(checkResumeForm({ ...valid, name: " " }), /name/i);
    assert.match(checkResumeForm({ ...valid, phone: "12345" }), /mobile/i);
    assert.match(checkResumeForm({ ...valid, role: "" }), /role/i);
    assert.match(checkResumeForm({ ...valid, heardFrom: "" }), /where/i);
    assert.match(checkResumeForm({ ...valid, file: null }), /resume/i);
    assert.match(checkResumeForm({ ...valid, file: file("cv.exe") }), /PDF/);
    assert.match(checkResumeForm({ ...valid, file: file("cv.pdf", MAX_RESUME_MB * 1024 * 1024 + 1) }), /10 MB/);
    assert.match(checkResumeForm({ ...valid, consent: false }), /tick/i);
  });
  it("offers exactly the sources the OS accepts", () => {
    assert.deepEqual(HEARD_FROM, [
      "WhatsApp", "Facebook / Instagram", "Naukri", "Apna", "WorkIndia", "Indeed", "LinkedIn", "Friend / Referral", "Other",
    ]);
  });
});
