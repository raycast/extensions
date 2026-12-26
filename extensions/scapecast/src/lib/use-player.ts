import { useSharedData } from "./shared-data";
import { getPlayer, getWeeklyGains } from "./wom";

export function usePlayerData(username: string) {
  const name = username.trim().toLowerCase();
  const player = useSharedData(`player:${name}`, (force) => getPlayer(username, force));
  const gains = useSharedData(player.data ? `gains:${name}` : undefined, (force) => getWeeklyGains(username, force));
  return { player, gains };
}
