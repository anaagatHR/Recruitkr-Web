import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Reads the --rk-* tokens straight from index.css, so this checks what ships.
const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
const token = (name: string) => {
  const m = new RegExp(`--rk-${name}:\\s*(#[0-9a-f]{6})`, "i").exec(css);
  assert.ok(m, `--rk-${name} not found in index.css`);
  return m[1];
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, minimum]: 4.5 body text, 3 large text / UI (focus ring, borders that carry meaning).
const PAIRS: [string, string, number][] = [
  ["ink", "canvas", 4.5],
  ["ink", "surface", 4.5],
  ["muted", "canvas", 4.5],
  ["muted", "surface", 4.5],
  ["brand", "canvas", 4.5], // eyebrow, links
  ["brand", "surface", 4.5], // outline button
  ["brand", "brand-tint", 4.5], // select pills, company chips
  ["ink", "brand-tint", 4.5],
  ["accent", "canvas", 3], // focus ring, check icons
  ["accent", "surface", 3],
  ["ink", "accent-bright", 4.5], // badges on bright green
  ["ink", "spark", 4.5], // "New" micro-badges
];

test("contrast: white text on the CTA and brand fills passes AA", () => {
  assert.ok(contrast("#FFFFFF", token("accent")) >= 4.5, "white on accent");
  assert.ok(contrast("#FFFFFF", token("brand")) >= 4.5, "white on brand");
});

for (const [fg, bg, min] of PAIRS) {
  test(`contrast: ${fg} on ${bg} >= ${min}:1`, () => {
    const ratio = contrast(token(fg), token(bg));
    assert.ok(ratio >= min, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
  });
}

test("contrast: accent-bright is never body text on light surfaces (documents why)", () => {
  assert.ok(contrast(token("accent-bright"), token("canvas")) < 3);
});
