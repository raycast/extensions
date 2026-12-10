import { getPreferenceValues } from "@raycast/api";
import { inspectWorkstream, workstreamFromUri } from "./workstream-context.ts";

export default async function provideResource({ uri }: { uri: string }) {
  const context = await inspectWorkstream(
    getPreferenceValues<Preferences>(),
    workstreamFromUri(uri),
  );
  return {
    text: JSON.stringify(context, null, 2),
    mimeType: "application/json",
  };
}
