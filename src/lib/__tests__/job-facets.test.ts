/**
 * City / job type / work mode mapping from OS job records (jobs sync fix).
 * Run with: npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { matchesFilter, normalizeApiJob } from "../jobs";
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
