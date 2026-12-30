import { environment } from "@raycast/api";
import { changeConnection, loadSetup } from "./control";
import { favoriteId, type Favorite } from "./favorite-model";
import { readFavorites } from "./favorite-store";
import { readDirectory, type Selection } from "./servers";

export async function loadFavorites(regular: boolean, core: boolean) {
  const report = await loadSetup();
  const { executable, status } = report;
  const directory = (secure: boolean) =>
    executable && status?.state
      ? readDirectory(executable, secure, undefined, environment.supportPath).catch(() => undefined)
      : undefined;
  const [standard, secure] = await Promise.all([
    regular ? directory(false) : undefined,
    core ? directory(true) : undefined,
  ]);
  return { report, standard, secure };
}

export function connectFavorite(
  item: Favorite,
  target: Selection,
  executable: string,
  view?: Parameters<typeof changeConnection>[1],
) {
  // Recheck on both sides of a confirmation, without reselecting a route's server.
  return changeConnection(target, view, async (client) => {
    if (client !== executable) return false;
    const items = await readFavorites().catch(() => []);
    return items.some((f) => favoriteId(f) === favoriteId(item) && (view || f.isDefault));
  });
}
