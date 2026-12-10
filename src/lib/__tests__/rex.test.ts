import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPromptSuppressed } from "../promptPaths";
import { linkParts, readUtm, shouldShowRex } from "../rex";

const show = (pathname: string, signedIn = false, studio = false) =>
  shouldShowRex({ pathname, signedIn, studio });

describe("shouldShowRex", () => {
  it("hidden on suppressed paths", () => {
    for (const p of ["/privacy-policy", "/dashboard/x", "/signup"]) assert.equal(show(p), false, p);
    for (const p of ["/", "/jobs"]) assert.equal(show(p), true, p);
  });

  it("hidden for signed-in users and studio preview", () => {
    assert.equal(show("/", true), false);
    assert.equal(show("/", false, true), false);
  });
});

describe("readUtm", () => {
  it("keeps only utm_ keys", () => {
    assert.deepEqual(readUtm("?utm_source=ig&x=1"), { utm_source: "ig" });
  });

  it("cuts long values to the 200 characters the server accepts", () => {
    assert.equal(readUtm(`?utm_content=${"a".repeat(300)}`).utm_content, "a".repeat(200));
  });
});

describe("isPromptSuppressed", () => {
  it("matches prefix and subpaths only", () => {
    assert.equal(isPromptSuppressed("/terms"), true);
    assert.equal(isPromptSuppressed("/terms/x"), true);
    assert.equal(isPromptSuppressed("/termsheet"), false);
  });
});

describe("linkParts", () => {
  it("links site paths and recruitkr.com links, nothing else", () => {
    assert.deepEqual(linkParts("Details go to recruiters, see /privacy-policy."), [
      { text: "Details go to recruiters, see " },
      { text: "/privacy-policy", href: "/privacy-policy" },
      { text: "." },
    ]);
    assert.deepEqual(linkParts("recruitkr.com/candidates par ya https://www.recruitkr.com/contact"), [
      { text: "recruitkr.com/candidates", href: "/candidates" },
      { text: " par ya " },
      { text: "https://www.recruitkr.com/contact", href: "/contact" },
    ]);
    assert.deepEqual(linkParts("24/7 and/or https://evil.com/contact <b>"), [
      { text: "24/7 and/or https://evil.com/contact <b>" },
    ]);
  });
});
