import { Color, Icon, type Image } from "@raycast/api";
import { providerInfo } from "./providers";

/** Bundled Management Center logos; monochrome marks follow Raycast’s text color. */
export function providerIcon(provider: string): Image.ImageLike {
  const info = providerInfo(provider);
  return info.logo ? { source: info.logo, ...(info.monochrome ? { tintColor: Color.PrimaryText } : {}) } : Icon.Person;
}
