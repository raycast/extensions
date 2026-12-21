import { PhotoTilesCard } from "../widget-card";
import { latestTiles } from "../widget-data";

/** Your newest photos and videos, with Photos' own thumbnails. */
export default function LatestPhotos() {
  return (
    <PhotoTilesCard
      read={latestTiles}
      empty={{ title: "Your library is empty", subtitle: "Photos and videos you add to Photos show here" }}
    />
  );
}
