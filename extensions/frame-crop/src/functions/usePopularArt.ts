import { useFetch } from "@raycast/utils";
import { Artwork } from "../types";
import { FRAME_CROP_API_URL } from "../../config.json";

const toArtworkList = (result: unknown) => {
  if (!Array.isArray(result)) {
    throw new Error("Unexpected response from Frame Crop");
  }
  return { data: result as Artwork[] };
};

// `data` is always an array: empty until the first response arrives, then cached between launches.
export const usePopularArt = () =>
  useFetch(`${FRAME_CROP_API_URL}/raycast/popular`, {
    method: "GET",
    headers: {
      Authorization: "FC-RAYCAST",
      "Content-Type": "application/json",
      "X-Extension-Origin": "raycast-extension",
    },
    mapResult: toArtworkList,
    initialData: [],
    failureToastOptions: { title: "Failed to fetch popular art" },
  });
