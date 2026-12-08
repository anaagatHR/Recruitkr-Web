/**
 * RecruitKr's track record: the one place these figures live, so every page
 * shows the same numbers. They used to be typed out per section and drifted
 * ("100+" placed on the homepage, "10,000+" on /success-stories, "12,000+" in
 * the join prompt). Change a figure here and it changes everywhere.
 *
 * These are company claims, not live data. The live board counts (open jobs)
 * come from /api/v1/stats, see siteStats.ts.
 */
export const TRACK_RECORD = {
  candidatesPlaced: { value: 100, suffix: "+" },
  hiringCompanies: { value: 50, suffix: "+" },
  internsTrained: { value: 200, suffix: "+" },
  placementSatisfaction: { value: 100, suffix: "%" },
} as const;

/** "50+", "100%" etc. */
export const fact = (key: keyof typeof TRACK_RECORD) => `${TRACK_RECORD[key].value}${TRACK_RECORD[key].suffix}`;
