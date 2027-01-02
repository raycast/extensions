import { useCachedPromise } from "@raycast/utils";
import { getFantasyLeagues, getFollowedTeams } from "./storage";

export function useFollowedTeams() {
  return useCachedPromise(getFollowedTeams, [], { keepPreviousData: true });
}

export function useFantasyLeagues() {
  return useCachedPromise(getFantasyLeagues, [], { keepPreviousData: true });
}
