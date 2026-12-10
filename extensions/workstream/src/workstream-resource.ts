import { getPreferenceValues } from "@raycast/api";
import { inspectWorkstream, workstreamFromUri } from "./workstream-context.ts";
import type { Settings } from "./workstream.ts";

export default async function provideResource({ uri }: { uri: string }) {
  const context = await inspectWorkstream(
    getPreferenceValues<Settings>(),
    workstreamFromUri(uri),
  );
  return {
    text: JSON.stringify(context, null, 2),
    mimeType: "application/json",
  };
}
