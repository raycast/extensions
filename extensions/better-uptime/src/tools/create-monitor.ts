import { Tool } from "@raycast/api";
import { apiFetch } from "../api";
import { checkFrequencies, endpoints, monitorTypeTitles } from "../constants";
import { formatDuration } from "../format";
import { MonitorItem } from "../interface";
import {
  buildMonitorPayload,
  defaultMonitorValues,
  MonitorFormValues,
  validateKeyword,
  validatePort,
  validateStatusCodes,
  validateUrl,
} from "../monitor-payload";
import { describeMonitor } from "../tool-data";

type Input = {
  /**
   * What to monitor: a full URL like "https://raycast.com" for website checks, or a host like "raycast.com" for
   * ping, TCP and UDP checks.
   */
  url: string;
  /**
   * A name for the monitor. Leave it out to let Better Stack name it after the URL.
   */
  name?: string;
  /**
   * The kind of check. "status" checks that a website is reachable and is the default. "keyword" and
   * "keyword_absence" check that a page does or doesn't contain `keyword`. "expected_status_code" checks for
   * `statusCodes`. "ping" pings a host. "tcp" and "udp" check `port` on a host.
   */
  monitorType?: "status" | "keyword" | "keyword_absence" | "expected_status_code" | "ping" | "tcp" | "udp";
  /**
   * The text to look for, for "keyword", "keyword_absence" and "udp" monitors.
   */
  keyword?: string;
  /**
   * The HTTP status codes to expect, separated by commas, for "expected_status_code" monitors.
   */
  statusCodes?: string;
  /**
   * The port to check, for "tcp" and "udp" monitors.
   */
  port?: string;
  /**
   * How often to check, in seconds: 30, 45, 60, 120, 180, 300, 600, 900 or 1800. Defaults to 180.
   */
  checkFrequency?: number;
};

const supportedTypes = ["status", "keyword", "keyword_absence", "expected_status_code", "ping", "tcp", "udp"];

// The same values and checks as the Add Monitor form, so both create the same monitor
function getValues(input: Input): MonitorFormValues {
  const type = input.monitorType ?? "status";
  if (!supportedTypes.includes(type)) throw new Error(`"${type}" isn't a monitor type this tool can create.`);

  const frequency = input.checkFrequency === undefined ? 180 : Number(input.checkFrequency);
  if (!checkFrequencies.includes(frequency)) {
    throw new Error(`Check every ${checkFrequencies.join(", ")} seconds, not ${input.checkFrequency}.`);
  }

  const values: MonitorFormValues = {
    ...defaultMonitorValues,
    monitor_type: type,
    url: String(input.url ?? ""),
    pronounceable_name: input.name?.trim() ?? "",
    required_keyword: input.keyword ?? "",
    expected_status_codes: input.statusCodes ?? "",
    port: input.port === undefined ? "" : String(input.port),
    check_frequency: String(frequency),
  };

  const problems = [
    ["url", validateUrl(values.url, type)],
    ["keyword", validateKeyword(values.required_keyword, type)],
    ["statusCodes", validateStatusCodes(values.expected_status_codes, type)],
    ["port", validatePort(values.port, type)],
  ].filter(([, problem]) => problem);

  if (problems.length > 0) throw new Error(problems.map(([field, problem]) => `${field}: ${problem}`).join("; "));

  return values;
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const values = getValues(input);
  const payload = buildMonitorPayload(values);

  return {
    message: `Create a monitor for ${payload.url}?`,
    info: [
      { name: "URL", value: String(payload.url) },
      { name: "Name", value: values.pronounceable_name || undefined },
      { name: "Type", value: monitorTypeTitles[values.monitor_type] ?? values.monitor_type },
      { name: "Keyword", value: payload.required_keyword ? String(payload.required_keyword) : undefined },
      {
        name: "Status Codes",
        value: Array.isArray(payload.expected_status_codes) ? payload.expected_status_codes.join(", ") : undefined,
      },
      { name: "Port", value: payload.port ? String(payload.port) : undefined },
      { name: "Check Every", value: formatDuration(Number(values.check_frequency)) },
      { name: "Alerts", value: "E-mail" },
    ],
  };
};

/**
 * Create a monitor that checks a website or host and alerts by e-mail when it's down.
 */
export default async function (input: Input) {
  const result = await apiFetch<{ data: MonitorItem }>(endpoints.monitors, {
    method: "POST",
    body: buildMonitorPayload(getValues(input)),
  });

  return { monitor: describeMonitor(result.data) };
}
