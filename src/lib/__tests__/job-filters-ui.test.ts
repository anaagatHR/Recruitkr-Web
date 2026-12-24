/**
 * What the /jobs chips and the homepage category cards offer.
 * Run with: npm test
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { withOpenings } from "../../components/JobShowcase";
import { normalizeApiJob } from "../jobs";

const internship = normalizeApiJob({ _id: "1", jobTitle: "Design Intern", employmentType: "Internship", workMode: "On-site" })!;

describe("/jobs filter chips", () => {
  it("offers Remote once", async () => {
    // tsx compiles these screens with the classic JSX runtime and cannot load images; Next does both.
    Object.assign(globalThis, { React });
    registerHooks({ load: (url, context, next) => (url.endsWith(".png") ? { format: "commonjs", source: "", shortCircuit: true } : next(url, context)) });
    const { default: JobsScreen } = await import("../../screens/JobsScreen");
    const html = renderToStaticMarkup(createElement(JobsScreen, { initialJobs: [internship] }));
    assert.equal(html.match(/<button[^>]*>Remote<\/button>/g)?.length, 1);
  });
});

describe("homepage category cards", () => {
  const card = (href: string) => ({ title: "T", subtitle: "S", cta: "C", icon: (() => null) as never, accent: "#264a7f", image: "/x.webp", href });

  it("counts a category with openings and keeps its link", () => {
    const shown = withOpenings(card("/jobs?type=Internship"), [internship]);
    assert.equal(shown.href, "/jobs?type=Internship");
    assert.match(shown.jobCount!, /^1 job/);
  });

  it("says so and links to every job when a category is empty", () => {
    const shown = withOpenings(card("/jobs?mode=Remote"), [internship]);
    assert.equal(shown.href, "/jobs");
    assert.equal(shown.jobCount, undefined);
    assert.match(shown.subtitle, /no openings/i);
  });
});
