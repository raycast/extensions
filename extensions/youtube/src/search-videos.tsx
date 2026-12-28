import { RequireApiKey } from "./components/require-api-key";
import { LaunchProps } from "@raycast/api";
import { SearchVideoList } from "./components/video_search";

export default function SearchVideos(
  props: LaunchProps<{ arguments: { query?: string; fallbackText?: string | undefined } }>,
) {
  return (
    <RequireApiKey>
      <SearchVideoList searchQuery={props.arguments.query ?? props.fallbackText} />
    </RequireApiKey>
  );
}
