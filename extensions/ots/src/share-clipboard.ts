import { Clipboard, Toast, getPreferenceValues, showHUD, showToast } from "@raycast/api";
import { DEFAULT_EXPIRY, findExpiry } from "./lib/expiry";
import { createSecret } from "./lib/ots";
import { DEFAULT_REGION, isRegion } from "./lib/regions";
import { validateSecret } from "./lib/secret";
import { VERSION } from "./lib/version";

export default async function Command(): Promise<void> {
  const check = validateSecret(await Clipboard.readText());
  if (!check.ok) {
    await showToast({ style: Toast.Style.Failure, title: check.message });
    return;
  }

  const preferences = getPreferenceValues<Preferences>();
  const expiry = findExpiry(preferences.defaultExpiry ?? DEFAULT_EXPIRY);
  const region =
    preferences.defaultRegion && isRegion(preferences.defaultRegion) ? preferences.defaultRegion : DEFAULT_REGION;

  try {
    const { url } = await createSecret({
      plaintext: check.secret,
      expiresInSeconds: expiry.seconds,
      region,
      clientVersion: VERSION,
    });
    await Clipboard.copy(url, { concealed: true });
    await showHUD(`One-time link copied · expires in ${expiry.shortLabel}`);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't reach OTS, so nothing was copied",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
