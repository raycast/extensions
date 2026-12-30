import { environment } from "@raycast/api";

export const apiUrl = environment.isDevelopment ? "http://127.0.0.1:6100/v1" : "https://api.resilience.club/v1";

const webUrl = environment.isDevelopment ? "http://localhost:6101" : "https://resilience.club";

export function getWebUrl(path: string) {
  return `${webUrl}${path}`;
}
