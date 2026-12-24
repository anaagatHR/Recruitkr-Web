import { test } from "node:test";
import assert from "node:assert/strict";
import { Building2, Cctv, Gem, GraduationCap, Hammer, Headset, Shirt } from "lucide-react";
import { CARD_ACCENTS, industryVisual, jobVisual } from "@/lib/companyVisual";

const job = (company: string, sector: string, title: string) => ({ company, sector, title });

test("visual: the employer's trade beats the role title", () => {
  assert.equal(jobVisual(job("Luxury Jewellery Brand", "Retail Sales (Jewellery)", "Retail Sales Officer")).icon, Gem);
  assert.equal(jobVisual(job("Teamlease EDTech", "Sales & Distribution Operations", "S&D Operations Associate")).icon, GraduationCap);
  assert.equal(jobVisual(job("MISTRI", "Marketing", "Social Media Manager")).icon, Hammer);
  assert.equal(jobVisual(job("", "Field Service (CCTV)", "CCTV Technician")).icon, Cctv);
});

test("visual: a company's trade does not depend on which of its departments is hiring", () => {
  for (const sector of ["Office Support", "Sales (Shirt Manufacturing)"]) {
    assert.equal(industryVisual({ company: "About Men", sector })?.icon, Shirt);
  }
});

test("visual: an unknown trade falls back to the role, without claiming it as the company's", () => {
  assert.deepEqual(jobVisual(job("Neon", "Telecalling", "Telecaller")), { icon: Headset });
  assert.deepEqual(jobVisual(job("", "General", "CCTV Technician")), { icon: Cctv });
  assert.deepEqual(jobVisual(job("White Edicots", "General", "Manager")), { icon: Building2 });
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test("accents: distinct, one per list position, and white text on each passes AA", () => {
  const colours = CARD_ACCENTS.map((cls, i) => {
    const m = /^\[&:nth-child\(6n\+(\d)\)\]:\[--job-accent:(#[0-9a-f]{6})\]$/.exec(cls);
    assert.equal(m?.[1], String(i + 1));
    return m![2];
  });
  assert.equal(new Set(colours).size, 6);
  for (const colour of colours) assert.ok(1.05 / (luminance(colour) + 0.05) >= 4.5, colour);
});
