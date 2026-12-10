import { getPreferenceValues, MenuBarExtra, open, showHUD } from "@raycast/api";
import { openGridCamera } from "./helper";

export default function Command() {
  return (
    <MenuBarExtra
      icon={{
        source: {
          light: "icon-black.svg",
          dark: "icon-white.svg",
        },
      }}
    >
      <OpenCamera />
    </MenuBarExtra>
  );
}

function OpenCamera() {
  const { verticalGrid, horizontalGrid, mirror } = getPreferenceValues<Preferences>();

  if (verticalGrid || horizontalGrid) {
    try {
      openGridCamera({ vertical: verticalGrid, horizontal: horizontalGrid, mirror });
    } catch (error) {
      showHUD(error instanceof Error ? error.message : "Couldn't open the camera");
    }
  } else {
    open(`${process.env.RAYCAST_SCHEME ?? "raycast"}://extensions/raycast/system/open-camera`);
  }

  return null;
}
