import type {
  ComponentStatusValue,
  StatusAdapter,
  StatusSnapshot,
} from "@/types";
import type {
  MidjourneyLevel,
  MidjourneyStatusResponse,
} from "@/adapters/midjourney/types";
import { fetchJson } from "@/lib/fetch-json";
import { componentStatusToIndicator, worstIndicator } from "@/lib/indicator";
import { overallDescription } from "@/lib/snapshot-text";
import { normalizeSiteUrl } from "@/lib/url";

const MIDJOURNEY_HOST = "status.midjourney.com";
const STATUS_DATA =
  "https://storage.googleapis.com/midjourney-status/status-v2.json";

function levelToComponentStatus(level: MidjourneyLevel): ComponentStatusValue {
  switch (level) {
    case "success":
    case "info":
      return "operational";
    case "warning":
      return "degraded_performance";
    case "error":
      return "major_outage";
  }
}

export const midjourneyAdapter: StatusAdapter = {
  async detect(siteUrl: string): Promise<boolean> {
    return new URL(normalizeSiteUrl(siteUrl)).hostname === MIDJOURNEY_HOST;
  },

  async fetchSnapshot(): Promise<StatusSnapshot> {
    const fetchedAt = new Date().toISOString();
    const data = await fetchJson<MidjourneyStatusResponse>(STATUS_DATA);

    const headlines = data.headlines.map(({ label, message, status }) => ({
      label,
      message: message.replaceAll("**", ""),
      status: levelToComponentStatus(status),
    }));
    const incidents = headlines
      .filter(({ status }) => status !== "operational")
      .map(({ label, message, status }) => ({
        id: label,
        name: message,
        status: "ongoing",
        impact: componentStatusToIndicator(status),
        updatedAt: data.fetched,
        affectedComponentIds: [label],
      }));
    const indicator = worstIndicator([
      componentStatusToIndicator(levelToComponentStatus(data.overall_status)),
      ...incidents.map(({ impact }) => impact),
    ]);

    return {
      pageName: "Midjourney",
      pageUrl: `https://${MIDJOURNEY_HOST}`,
      overallDescription: overallDescription(indicator, incidents.length),
      indicator,
      components: headlines.map(({ label, status }) => ({
        id: label,
        name: label,
        status,
      })),
      incidents,
      fetchedAt,
    };
  },
};
