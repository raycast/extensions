import { loadSharedData, useSharedData } from "./shared-data";
import { getPlayer, getWeeklyGains } from "./wom";

export function usePlayerData(username: string) {
  const name = username.trim().toLowerCase();
  const fetchGains = (force: boolean) => getWeeklyGains(username, force);
  const player = useSharedData(`player:${name}`, (force) => getPlayer(username, force));
  const gains = useSharedData(player.data ? `gains:${name}` : undefined, fetchGains);
  // Gains have no key until the player has loaded, so after the player reloads they are loaded by key directly.
  const reload = async () => {
    const playerError = await player.reload();
    if (playerError) return [playerError];
    return [undefined, await loadSharedData(`gains:${name}`, fetchGains, true)];
  };
  return { player, gains, reload };
}
