import type { LaunchProps } from "@raycast/api";
import { Browser } from "./components/browser";

export default function Search({ fallbackText }: LaunchProps) {
  return <Browser hierarchy="search" placeholder="Search for music" initialText={fallbackText} />;
}
