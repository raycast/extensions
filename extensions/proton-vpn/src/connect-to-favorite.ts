import { showToast, Toast } from "@raycast/api";
import { openCommand, recoveryAction, setupAction } from "./control";
import { connectFavorite, loadFavorites } from "./favorite-connection";
import { resolveFavorite } from "./favorite-model";
import { readFavorites } from "./favorite-store";

export default async function Command() {
  const fail = async (title: string, message: string, setup = false) => {
    await showToast({
      style: Toast.Style.Failure,
      title,
      message,
      primaryAction: recoveryAction(
        setup ? setupAction("favorites") : { title: "Open Favorites", onAction: () => openCommand("favorites") },
      ),
    });
  };
  const items = await readFavorites().catch(() => undefined);
  if (!items) return fail("Couldn’t read favorites", "Open Favorites and refresh.");
  const item = items.find((f) => f.isDefault);
  if (!item) return fail("No default favorite", "Choose Set as Default in Favorites.");
  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking default favorite…" });
  const { report, standard, secure } = await loadFavorites(!item.entry, !!item.entry);
  const catalog = item.entry ? secure : standard;
  await toast.hide().catch(() => undefined);
  if (!report.status?.state || !report.executable)
    return fail("Couldn’t check Proton VPN", "Review setup before connecting.", true);
  if (catalog?.free) return fail("Favorites need a paid plan", "Use Quick Connect on the Free plan.");
  if (!catalog) return fail("Couldn’t read the server list", "Refresh Favorites.");
  const row = resolveFavorite(item, catalog, report.status);
  if (!row) return fail("Default favorite unavailable", "Check Favorites or choose another default.");
  await connectFavorite(item, row.target, report.executable);
}
