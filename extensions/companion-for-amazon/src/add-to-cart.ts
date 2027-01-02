import { LaunchProps, Toast, getPreferenceValues, showToast } from "@raycast/api";
import { findAsin } from "./lib/parsers";
import { currentSafariUrl } from "./lib/safari";
import { storeById, storeFromUrl } from "./lib/stores";
import { addToCartWithToast } from "./lib/ui";

/** Without input, use the product in the front Safari tab. The clipboard is deliberately not read. */
async function detectProduct(): Promise<string> {
  const tab = (await currentSafariUrl()) ?? "";
  return storeFromUrl(tab) && findAsin(tab) ? tab : "";
}

export default async function AddToCart({ arguments: args }: LaunchProps<{ arguments: Arguments.AddToCart }>) {
  const input = args.product?.trim() || (await detectProduct());
  const asin = findAsin(input);
  if (!asin) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Amazon Product Found",
      message: "Open a product page in Safari or enter a link. Open short links (amzn.to, amzn.eu) first.",
    });
    return;
  }
  const quantity = args.quantity?.trim() ? Number(args.quantity) : 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    await showToast({ style: Toast.Style.Failure, title: "Invalid Quantity", message: args.quantity });
    return;
  }
  const store = storeFromUrl(input) ?? storeById(getPreferenceValues<Preferences>().defaultStore);
  await addToCartWithToast(store, asin, quantity);
}
