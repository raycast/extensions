import { Tool } from "@raycast/api";

import { addStatusReportUpdate } from "../api/client";
import { describeImpacts, parseDate } from "../utils";

type Input = {
  /** The ID of the Status Report. Fetch from show-status-reports. Filter such that status is NOT 'resolved' */
  statusReportId: string;
  message: string;
  /** The status of the update. Based on user entry, set this as one of the following EXACTLY: 'investigating' or 'identified' or 'monitoring' or 'resolved'. If status is not obvious, prompt user to re-enter. */
  status: "investigating" | "identified" | "monitoring" | "resolved";
  /** The start date of the update. The date CANNOT be in the past. Parse it as a date. If no date given, use current. */
  date?: string;
  /** The new impact on each component. Only set if the user says the impact changed: components left out keep their impact, and resolving the report sets all of them back to operational. Use the 'pageComponentIds' of the Status Report, and show-page-components to match them to names. */
  componentImpacts?: {
    pageComponentId: string;
    impact: "operational" | "degraded_performance" | "partial_outage" | "major_outage";
  }[];
  /** Whether to email the subscribers of the status page. Defaults to true. Set to false only if the user asks not to notify. */
  notify?: boolean;
};

export default async function ({ date, notify = true, ...input }: Input) {
  return addStatusReportUpdate({ ...input, notify, date: parseDate(date) });
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  return {
    info: [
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
        name: "Status Report ID",
        value: input.statusReportId,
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
