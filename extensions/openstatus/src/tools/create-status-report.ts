import { Tool } from "@raycast/api";

import { createStatusReport } from "../api/client";
import { describeImpacts, parseDate } from "../utils";

type Input = {
  /** The ID of the Status Page. Fetch from show-status-pages */
  pageId: string;
  title: string;
  message: string;
  /** The status of the update. Based on user entry, set this as one of the following: investigating, identified, monitoring, resolved */
  status: "investigating" | "identified" | "monitoring" | "resolved";
  /** The start date of the incident. The date CANNOT be in the past. Parse it as a date. */
  date?: string;
  /** The impact on each affected component of the Status Page. Fetch the component IDs from show-page-components. Only set if the user mentions affected components or services. If the impact is not obvious, use 'degraded_performance'. */
  componentImpacts?: {
    pageComponentId: string;
    impact: "operational" | "degraded_performance" | "partial_outage" | "major_outage";
  }[];
  /** Whether to email the subscribers of the status page. Defaults to true. Set to false only if the user asks not to notify. */
  notify?: boolean;
};

export default async function ({ date, notify = true, ...input }: Input) {
  return createStatusReport({ ...input, notify, date: parseDate(date) });
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  return {
    info: [
      {
        name: "Title",
        value: input.title,
      },
      {
        name: "Message",
        value: input.message,
      },
      {
        name: "Start Date",
        value: input.date,
      },
      {
        name: "Status",
        value: input.status,
      },
      {
        name: "Page ID",
        value: input.pageId,
      },
      {
        name: "Component Impacts",
        value: await describeImpacts(input.componentImpacts),
      },
      {
        name: "Notify Subscribers",
        value: (input.notify ?? true) ? "Yes" : "No",
      },
    ],
  };
};
