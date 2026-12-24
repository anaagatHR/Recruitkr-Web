/**
 * City / job type / work mode mapping from OS job records (jobs sync fix).
 * Run with: npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatExperience, jobFacts, matchesFilter, matchesSearch, normalizeApiJob, remoteAsMode } from "../jobs";
import { CITIES, citySlugsFor, matchCity } from "../locations";

const job = (fields: Record<string, unknown>) =>
  normalizeApiJob({ _id: "6b21006a38071305903fbbca", jobTitle: "Office Boy", createdAt: "2026-12-15T00:00:00Z", ...fields })!;
const city = (slug: string) => CITIES.find((c) => c.slug === slug)!;

describe("city mapping", () => {
  it("finds Jaipur at the end of a street address", () => {
    assert.deepEqual(citySlugsFor("416-B, Adarsh Nagar, near Geeta Bhawan, Jaipur"), ["jaipur"]);
    assert.deepEqual(job({ jobLocation: "Pipla Bharat Singh, Ring Road, Bhankrota, Jaipur" }).cities, ["jaipur"]);
  });

  it("puts a multi-city job on every listed city page", () => {
    const multi = job({ jobLocation: "Beawar, Ajmer, Kota, Chittorgarh, Bikaner, Sri Ganganagar, Jodhpur, Sikar (Rajasthan)" });
    assert.deepEqual([...multi.cities].sort(), ["ajmer", "jodhpur", "kota"]);
    for (const slug of ["ajmer", "kota", "jodhpur"]) assert.equal(matchCity([multi], city(slug)).length, 1, slug);
    assert.equal(matchCity([multi], city("jaipur")).length, 0);
  });

  it("does not guess for an unknown city, a placeholder, or a near-miss word", () => {
    assert.deepEqual(citySlugsFor("Mysore, Mangalore (Karnataka)"), []);
    assert.deepEqual(job({ jobLocation: "" }).cities, []);
    assert.deepEqual(citySlugsFor("Kotputli"), []);
    // A Noida job is no longer listed on the Jaipur page just for not being remote.
    assert.equal(matchCity([job({ jobLocation: "Noida Sector 4, Uttar Pradesh" })], city("jaipur")).length, 0);
  });

  it("prefers the OS `cities` field over the location text", () => {
    assert.deepEqual(job({ jobLocation: "Head office, Jaipur", cities: ["Gurugram", "Bengaluru"] }).cities, ["gurugram", "bengaluru"]);
    assert.deepEqual(job({ jobLocation: "Mansarovar", cities: [] }).cities, ["jaipur"]);
  });
});

describe("job type mapping", () => {
  it("uses the explicit field in any common spelling", () => {
    assert.equal(job({ employmentType: "Internship" }).type, "Internship");
    assert.equal(job({ employment_type: "Part-time" }).type, "Part-time");
    assert.equal(job({ employmentType: "FULL_TIME" }).type, "Full-time");
    assert.equal(job({ employmentType: "Freelance" }).type, "Contract");
  });

  it("reads an unambiguous phrase when the field is 'Not specified'", () => {
    assert.equal(job({ employmentType: "Not specified", jobTitle: "Marketing Intern" }).type, "Internship");
    const partTime = job({ employmentType: "Not specified", description: "Part-time evening shift, 4 hours a day." });
    assert.equal(partTime.type, "Part-time");
    assert.equal(partTime.typeKnown, true);
  });

  it("defaults to Full-time, flagged unknown, and ignores loose words", () => {
    const plain = job({ employmentType: "Not specified", description: "We handle contract manufacturing for FMCG brands." });
    assert.equal(plain.type, "Full-time");
    assert.equal(plain.typeKnown, false);
  });
});

describe("work mode mapping", () => {
  it("maps the OS work_mode / workModes fields", () => {
    assert.equal(job({ workMode: "Remote" }).workMode, "Remote");
    assert.equal(job({ workModes: ["hybrid"] }).workMode, "Hybrid");
    assert.equal(job({ workMode: "On-site" }).workModeKnown, true);
  });

  it("derives Remote from the location or title, else On-site (unknown)", () => {
    const wfh = job({ jobLocation: "Work from home", workModes: [] });
    assert.equal(wfh.workMode, "Remote");
    assert.equal(matchCity([wfh], city("remote")).length, 1);
    const office = job({ jobLocation: "C-Scheme, Jaipur", description: "No work from home." });
    assert.equal(office.workMode, "On-site");
    assert.equal(office.workModeKnown, false);
  });
});

describe("matchesFilter", () => {
  it("is the same rule for the listing and the category counts", () => {
    const jobs = [job({ employmentType: "Internship" }), job({ workMode: "Remote" }), job({})];
    assert.equal(jobs.filter((j) => matchesFilter(j, ["Internship"], [])).length, 1);
    assert.equal(jobs.filter((j) => matchesFilter(j, [], ["Remote"])).length, 1);
    assert.equal(jobs.filter((j) => matchesFilter(j, [], [])).length, 3);
    // The unstated Full-time / On-site defaults are not counted as Full-time or On-site jobs.
    assert.equal(jobs.filter((j) => matchesFilter(j, ["Full-time"], [])).length, 0);
    assert.equal(jobs.filter((j) => matchesFilter(j, [], ["On-site"])).length, 0);
  });
});

describe("text search", () => {
  const pantaloons = job({ jobTitle: "Sales Executive", companyName: "Pantaloons", skills: ["Retail"] });

  it("finds a company's own jobs by name, any case or padding, and no others", () => {
    const board = [pantaloons, job({ companyName: "Asha Group (Real Estate)" }), job({ companyName: "" })];
    assert.deepEqual(board.filter((j) => matchesSearch(j, " pantaloons ")), [pantaloons]);
    assert.deepEqual(board.filter((j) => matchesSearch(j, "Asha Group (Real Estate)")), [board[1]]);
    assert.equal(board.filter((j) => matchesSearch(j, "")).length, 3);
  });

  it("also matches the title and skills", () => {
    assert.equal(matchesSearch(pantaloons, "sales exec"), true);
    assert.equal(matchesSearch(pantaloons, "retail"), true);
  });
});

describe("one Remote filter", () => {
  it("treats ?type=Remote as the Remote work mode", () => {
    const remote = job({ employmentType: "Full-time", workMode: "Remote" });
    assert.equal(matchesFilter(remote, ["Remote"], []), true);
    assert.equal(matchesFilter(job({ workMode: "On-site" }), ["Remote"], []), false);
    assert.deepEqual(remoteAsMode(["Internship", "Remote"], ["Remote"]), { types: ["Internship"], modes: ["Remote"] });
    assert.deepEqual(remoteAsMode(["Internship"], []), { types: ["Internship"], modes: [] });
  });

  it("finds a job whose only remote signal is its employment type", () => {
    assert.equal(matchesFilter(job({ employmentType: "Remote" }), [], ["Remote"]), true);
  });
});

describe("experience from the description", () => {
  const from = (description: string, fields = {}) => job({ experienceRequired: "", description, ...fields }).experience;

  it("reads the posting's own Experience line when the field is empty", () => {
    assert.equal(from("Salary: ₹30,000\nExperience: 1–3 years in sales operations\nPositions: 1"), "1–3 years");
    assert.equal(from("Experience: 1–2 years of front office"), "1–2 years");
    assert.equal(from("• Experience required: 2+ years (required)"), "2+ years");
    assert.equal(from("Experience: Freshers welcome"), "Freshers welcome");
    assert.equal(formatExperience(from("Experience: Freshers and experienced candidates both can apply")), "");
    const facts = jobFacts(job({ description: "Experience: 1–3 years in sales operations" }));
    assert.deepEqual(facts.find(([label]) => label === "Experience"), ["Experience", "1–3 years experience"]);
  });

  it("always prefers the API's value, and words it with its unit", () => {
    for (const [value, label] of [["1-3", "1–3 years experience"], ["2+", "2+ years experience"], ["0-1", "0–1 years experience"]]) {
      const experience = from("Experience: 4–6 years in sales", { experienceRequired: value });
      assert.equal(experience, value);
      assert.equal(formatExperience(experience), label);
    }
  });

  it("never guesses from prose, a salary note or a bare heading", () => {
    for (const text of [
      "",
      "Salary: ₹40,000 per month (based on experience)",
      "• Experience in clothing, fashion or garment sales preferred",
      "A company with 10 years of experience: join us.",
      "Experience:\nSalary: ₹20,000",
      // Real postings that name freshers or experienced people but no years.
      "Full-time, on-site role — freshers welcome.\nWho can apply: Male · 12th pass · Freshers welcome",
      "Who can apply: Experienced candidates only",
      "The workshop is hiring Experienced Carpenters.",
    ])
      assert.equal(from(text), "Not specified", text);
    assert.equal(formatExperience(from("Experience: Not specified")), "");
  });
});
