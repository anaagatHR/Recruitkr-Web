import localFont from "next/font/local";

/**
 * Liberation Serif Bold, cut down to Latin, for the odd emphasised word.
 * Renamed because its licence (OFL.txt) reserves the name "Liberation" for unmodified copies.
 */
export const serifAccent = localFont({
  src: "./rk-serif-accent-Bold.woff2",
  weight: "700",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
