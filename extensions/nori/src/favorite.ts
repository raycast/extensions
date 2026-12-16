import { showHUD } from "@raycast/api";
import { request } from "./nori";
export default async function Favorite() {
  try {
    const { song } = await request("now");
    if (!song) return showHUD("No song playing");
    await request("favorite", { id: song.id, on: !song.favorite });
    await showHUD(
      (song.favorite ? "Removed from favorites · " : "Added to favorites · ") +
        song.title,
    );
  } catch (e) {
    await showHUD((e as Error).message);
  }
}
