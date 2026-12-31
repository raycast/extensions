import { RequireApiKey } from "./components/require-api-key";
import { PopularVideoList } from "./components/popular_video";

export default function PopularVideo() {
  return (
    <RequireApiKey>
      <PopularVideoList />
    </RequireApiKey>
  );
}
