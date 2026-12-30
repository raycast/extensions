import type { LaunchProps } from "@raycast/api";
import { Browser } from "./components/browser";
import { ChooseMusic } from "./components/choose-music";
import type { Offer } from "./screens";

export default function Search({ fallbackText, launchContext }: LaunchProps<{ launchContext?: { offer?: Offer } }>) {
  const offer = launchContext?.offer;
  if (offer) return <ChooseMusic {...offer} />;
  return <Browser hierarchy="search" placeholder="Search for music" initialText={fallbackText} />;
}
