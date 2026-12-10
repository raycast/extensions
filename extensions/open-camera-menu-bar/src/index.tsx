import { getPreferenceValues, MenuBarExtra, open, showHUD } from "@raycast/api";
import { useEffect, useState } from "react";
import { openGridCamera } from "./helper";

async function openCamera() {
  const { verticalGrid, horizontalGrid, mirror } = getPreferenceValues<Preferences>();

  if (verticalGrid || horizontalGrid) {
    await openGridCamera({ vertical: verticalGrid, horizontal: horizontalGrid, mirror });
  } else {
    await open(`${process.env.RAYCAST_SCHEME ?? "raycast"}://extensions/raycast/system/open-camera`);
  }
}

export default function Command() {
  // Keep the command alive until the camera has opened, so a failure can be reported.
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    openCamera()
      .catch((error) => showHUD(`Couldn't open the camera: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{
        source: {
          light: "icon-black.svg",
          dark: "icon-white.svg",
        },
      }}
    />
  );
}
