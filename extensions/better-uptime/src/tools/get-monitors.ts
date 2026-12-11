import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { MonitorItem } from "../interface";

// Credentials and request details that shouldn't be sent to the AI
const sensitiveAttributes = [
  "auth_username",
  "auth_password",
  "request_headers",
  "request_body",
  "environment_variables",
  "playwright_script",
  "proxy_host",
];

export default async function () {
  const monitors = await fetchAllPages<MonitorItem>(endpoints.monitors);

  return {
    data: monitors.map((monitor) => ({
      ...monitor,
      attributes: Object.fromEntries(
        Object.entries(monitor.attributes).filter(([key]) => !sensitiveAttributes.includes(key)),
      ),
    })),
  };
}
