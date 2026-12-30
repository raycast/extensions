import type { LaunchProps } from "@raycast/api";
import { VaultSearch } from "./search";

export default function Command(props: LaunchProps<{ launchContext?: { url?: string } }>) {
  return <VaultSearch passkeysOnly launchUrl={props.launchContext?.url} />;
}
