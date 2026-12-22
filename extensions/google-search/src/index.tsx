import { LaunchProps } from "@raycast/api";
import { GoogleSearchList } from "./GoogleSearchList";
import { isSearchMode } from "./utils/types";

export default function Command(props: LaunchProps<{ arguments: Arguments.Index }>) {
  const initialQuery = props.arguments?.query || props.fallbackText || "";
  const mode = props.arguments?.mode;
  return <GoogleSearchList initialMode={isSearchMode(mode) ? mode : undefined} initialQuery={initialQuery} />;
}
