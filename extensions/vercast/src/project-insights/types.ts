export type Feature = "web-analytics" | "cron-jobs" | "speed-insights";
export type Period = "24h" | "7d" | "30d";
export type ProjectSelection = {
  projectId: string;
  projectName: string;
  ownerId: string;
  teamId?: string;
  ownerSlug?: string;
  period: Period;
};
export const FEATURES = {
  "web-analytics": { title: "Web Analytics", command: "search-web-analytics", path: "analytics" },
  "cron-jobs": { title: "Cron Jobs", command: "search-cron-jobs", path: "settings/cron-jobs" },
  "speed-insights": { title: "Speed Insights", command: "search-speed-insights", path: "speed-insights" },
} as const;
export const PERIODS: { value: Period; title: string; milliseconds: number }[] = [
  { value: "24h", title: "Last 24 Hours", milliseconds: 24 * 3_600_000 },
  { value: "7d", title: "Last 7 Days", milliseconds: 7 * 24 * 3_600_000 },
  { value: "30d", title: "Last 30 Days", milliseconds: 30 * 24 * 3_600_000 },
];
export function timeWindow(period: Period, now = Date.now()) {
  const duration = PERIODS.find((item) => item.value === period)?.milliseconds ?? PERIODS[1].milliseconds;
  return { since: new Date(now - duration).toISOString(), until: new Date(now).toISOString(), duration };
}
export function dashboardUrl(feature: Feature, selection: ProjectSelection) {
  if (!selection.ownerSlug) return "https://vercel.com/dashboard";
  const owner = encodeURIComponent(selection.ownerSlug);
  return `https://vercel.com/${owner}/${encodeURIComponent(selection.projectName)}/${FEATURES[feature].path}`;
}
