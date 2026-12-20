import type { RewardRecord } from "./api";

export const MIN_REWARD = 100;
export const MAX_REWARD = 500;
export const DAILY_USER_SPEND_LIMIT = 3_000;
export const DAILY_APP_SPEND_LIMIT = 20_000;

export function findRewardByUser(
  rewards: RewardRecord[] | undefined,
  userId: string | undefined,
): RewardRecord | undefined {
  if (!userId) return undefined;

  return (rewards ?? []).find(
    (reward) => reward.user_id === userId || reward.user?.id === userId,
  );
}
