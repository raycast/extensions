// Made-up threads for store screenshots ("Show sample threads" in settings), so
// no real thread titles or project names end up in public images.
import type { BbProject, BbThread } from "./threads";

const MIN = 60_000;
const HOUR = 60 * MIN;

export const SAMPLE_PREFIX = "thr_sample";

export const SAMPLE_PROJECTS: BbProject[] = [
  { id: "proj_web", name: "website" },
  { id: "proj_app", name: "mobile-app" },
  { id: "proj_api", name: "api" },
  { id: "proj_docs", name: "docs" },
];

type Sample = {
  title: string;
  project: string;
  kind: "error" | "waiting" | "unread" | "running" | "quiet";
  ago: number;
};

const SAMPLES: Sample[] = [
  { title: "Fix flaky checkout test", project: "proj_web", kind: "error", ago: 4 * MIN },
  { title: "Which date format for the export?", project: "proj_api", kind: "waiting", ago: 9 * MIN },
  { title: "Add dark mode to settings", project: "proj_app", kind: "unread", ago: 12 * MIN },
  { title: "Speed up image uploads", project: "proj_api", kind: "unread", ago: 47 * MIN },
  { title: "Write the release notes for 2.4", project: "proj_docs", kind: "unread", ago: 3 * HOUR },
  { title: "Migrate the search page to the new API", project: "proj_web", kind: "running", ago: 2 * MIN },
  { title: "Offline mode for saved items", project: "proj_app", kind: "running", ago: 18 * MIN },
  { title: "Rate-limit the public endpoints", project: "proj_api", kind: "quiet", ago: 5 * HOUR },
  { title: "Onboarding emails", project: "proj_web", kind: "quiet", ago: 26 * HOUR },
  { title: "Push notification settings", project: "proj_app", kind: "quiet", ago: 2 * 24 * HOUR },
  { title: "Getting started guide", project: "proj_docs", kind: "quiet", ago: 4 * 24 * HOUR },
];

export function sampleThreads(now = Date.now()): BbThread[] {
  return SAMPLES.map((s, i) => {
    const at = now - s.ago;
    const unread = s.kind === "unread";
    return {
      id: `${SAMPLE_PREFIX}_${i}`,
      projectId: s.project,
      title: s.title,
      status: s.kind === "error" ? "error" : s.kind === "running" ? "active" : "idle",
      parentThreadId: null,
      archivedAt: null,
      lastReadAt: unread ? at - MIN : at + MIN,
      latestAttentionAt: at,
      statusChangedAt: at,
      updatedAt: at,
      hasPendingInteraction: s.kind === "waiting",
      runtime: null,
    };
  });
}
