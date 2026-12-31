import { Daytona, type DaytonaV2Client } from "@daytona/sdk";
import { AuthenticationError, QueueTimeoutError } from "@daytona/sdk/v2";
import { getDaytonaPreferences } from "./daytona-preferences";

const DAYTONA_CLOUD_HOSTS = ["api.daytona.com", "app.daytona.com", "app.daytona.io"];

export function createDaytonaClient(preferences: Preferences = getDaytonaPreferences()): DaytonaV2Client {
  assertDaytonaCloud(preferences.apiUrl);
  return new Daytona({ apiKey: preferences.apiKey }).v2;
}

// Daytona v2 only runs on Daytona Cloud. Stop when a self-hosted URL is still saved from Daytona v0,
// instead of sending the API key of that server to Daytona Cloud.
function assertDaytonaCloud(apiUrl: string | undefined): void {
  const url = apiUrl?.trim();
  if (!url) return;

  const host = URL.canParse(url) ? new URL(url).host : url;
  if (!DAYTONA_CLOUD_HOSTS.includes(host)) {
    throw new Error(
      `Self-hosted Daytona (${host}) is not supported. Clear API URL in the extension preferences to use Daytona Cloud.`,
    );
  }
}

export function getDaytonaErrorMessage(error: unknown): string {
  if (error instanceof AuthenticationError) {
    return "Daytona did not accept the API key. Create one at app.daytona.com/dashboard/keys.";
  }
  if (error instanceof QueueTimeoutError) {
    return "There was no free capacity in time. Try again later.";
  }
  return error instanceof Error ? error.message : String(error);
}
