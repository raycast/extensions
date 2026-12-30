import { Action } from "@raycast/api";

export default function OpenInPantheon({ path }: { path: string }) {
  return (
    <Action.OpenInBrowser icon="pantheon.png" title="Open in Pantheon" url={`https://pantheon.world/profile/${path}`} />
  );
}
