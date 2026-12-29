import { Action } from "@raycast/api";
import type { CaptureDTO } from "./capture-cli";

export function CopyContentAction({ capture }: { capture: CaptureDTO }) {
  const content =
    capture.content ||
    capture.urls.join("\n") ||
    capture.phoneNumbers?.join("\n");
  return content ? (
    <Action.CopyToClipboard title="Copy Content" content={content} />
  ) : (
    <Action.CopyToClipboard
      title="Copy Capture Link"
      content={capture.deepLinkURL}
    />
  );
}
