import { seekByWithHUD } from "./api/seek";
import { setSpotifyClient } from "./helpers/withSpotifyClient";

export default async function Command() {
  await setSpotifyClient();
  await seekByWithHUD(-15);
}
