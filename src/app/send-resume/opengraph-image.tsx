import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The WhatsApp / social preview card for recruitkr.com/send-resume (built once at build time).
export const alt = "Send your resume to RecruitKr. Free, 1 minute, no login.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Sora 700/800 (the site's heading font) for just the card's text, as in Next's docs. Built once
// at build time; if Google Fonts can't be reached the card falls back to the default font.
async function sora(weight: number, text: string) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Sora:wght@${weight}&text=${encodeURIComponent(text)}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? [{ name: "Sora", data: await (await fetch(url)).arrayBuffer(), weight: weight as 700 | 800, style: "normal" as const }] : [];
  } catch {
    return [];
  }
}

const LINES = ["CAREERS · NOW HIRING", "Send your resume to RecruitKr", "Free for candidates", "1 minute", "No login"];

export default async function Image() {
  const text = LINES.join("");
  const fonts = [...(await sora(700, text)), ...(await sora(800, text))];
  const logo = await readFile(join(process.cwd(), "src/assets/logo.jpeg"));
  const logoSrc = `data:image/jpeg;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#FAF8F3",
        padding: "64px 72px", fontFamily: fonts.length ? "Sora" : "sans-serif", position: "relative" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 14, display: "flex",
          background: "linear-gradient(90deg, #1D4E89 0%, #1D4E89 60%, #15803D 100%)" }} />
        <div style={{ display: "flex", alignItems: "center", background: "#FFFFFF", borderRadius: 18, padding: "14px 22px",
          alignSelf: "flex-start", boxShadow: "0 8px 30px rgba(20,33,61,0.10)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} height={56} alt="" />
        </div>
        <div style={{ display: "flex", marginTop: 56, fontSize: 30, fontWeight: 700, color: "#1D4E89", letterSpacing: 3 }}>
          {LINES[0]}
        </div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 76, fontWeight: 800, letterSpacing: -2, color: "#14213D", lineHeight: 1.05 }}>
          {LINES[1]}
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: "auto" }}>
          {LINES.slice(2).map((t) => (
            <div key={t} style={{ display: "flex", alignItems: "center", fontSize: 30, fontWeight: 600, color: "#14213D",
              background: "#E8EFF8", borderRadius: 999, padding: "12px 28px" }}>
              <div style={{ width: 14, height: 14, borderRadius: 999, background: "#15803D", marginRight: 14, display: "flex" }} />{t}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
