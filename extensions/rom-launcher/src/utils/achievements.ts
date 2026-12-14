import { Cache } from "@raycast/api";
import { Achievement, AchievementData } from "../types";

const BASE_URL = "https://retroachievements.org/API/";
const CACHE_EXPIRATION_MS = 60 * 60 * 1000;

const cache = new Cache();

function pointValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

async function fetchRA(
  endpoint: string,
  params: Record<string, string>,
  signal?: AbortSignal,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const url = new URL(endpoint, BASE_URL);
  Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }

  const data = await res.json();
  return data;
}
export async function getAchievements(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prefs: any,
  gameId: number,
  signal?: AbortSignal,
): Promise<Omit<AchievementData, "gameId"> | null> {
  if (
    signal?.aborted ||
    !prefs.retroAchievementsUsername ||
    !prefs.retroAchievementsApiKey
  ) {
    return null;
  }

  const cacheKey = `ra_v2_${gameId}`;

  const cached = cache.get(cacheKey);

  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (
        parsed.timestamp &&
        Date.now() - parsed.timestamp < CACHE_EXPIRATION_MS
      ) {
        const data: Omit<AchievementData, "gameId"> | undefined = parsed.data;
        if (
          data &&
          Array.isArray(data.achievements) &&
          Number.isSafeInteger(data.total) &&
          Number.isSafeInteger(data.earned) &&
          data.total >= 0 &&
          data.earned >= 0 &&
          data.earned <= data.total &&
          (data.total === 0 || data.achievements.length > 0)
        ) {
          if (parsed.individualPointsVerified === true) return data;
          // Earlier cache records replaced missing individual Points with zero.
          return {
            ...data,
            achievements: data.achievements.map((item) => ({
              ...item,
              points: item.points === 0 ? undefined : pointValue(item.points),
            })),
          };
        }
      }
    } catch {
      cache.remove(cacheKey);
    }
  }

  try {
    const info = await fetchRA(
      "API_GetGameInfoAndUserProgress.php",
      {
        z: prefs.retroAchievementsUsername,
        y: prefs.retroAchievementsApiKey,
        u: prefs.retroAchievementsUsername,
        g: String(gameId),
      },
      AbortSignal.any([
        ...(signal ? [signal] : []),
        AbortSignal.timeout(10000),
      ]),
    );

    if (signal?.aborted) {
      return null;
    }

    const rawAchievements = info.Achievements || info.achievements || {};
    const achievementList = Object.values(rawAchievements);

    const total = info.NumAchievements || 0;
    const earned = info.NumAwardedToUser || 0;

    // An empty or error response must not be cached as a game with zero achievements.
    if (
      pointValue(info.NumAchievements) === undefined ||
      pointValue(info.NumAwardedToUser) === undefined ||
      earned > total ||
      (total > 0 && !achievementList.length)
    ) {
      return null;
    }
    const expectedTotal = pointValue(info.NumAchievements);
    const expectedEarned = pointValue(info.NumAwardedToUser);
    let totalSum = 0;
    let earnedSum = 0;
    let allPointsKnown = true;
    let earnedPointsKnown = true;
    let earnedEntries = 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const achievements: Achievement[] = achievementList.map((a: any) => {
      const knownPoints = pointValue(a.Points);
      if (knownPoints === undefined) allPointsKnown = false;
      else totalSum += knownPoints;
      if (a.DateEarned) {
        earnedEntries++;
        if (knownPoints === undefined) earnedPointsKnown = false;
        else earnedSum += knownPoints;
      }

      return {
        id: String(a.ID || a.id),
        name: a.Title || a.title || "",
        description: a.Description || a.description || "",
        badgeUrl: a.BadgeName
          ? `https://media.retroachievements.org/Badge/${a.BadgeName}.png`
          : "",
        earned: !!a.DateEarned,
        dateEarned: a.DateEarned,
        earnedHardcore: !!a.DateEarnedHardcore,
        points: knownPoints,
        numAwarded: a.NumAwarded || 0,
        numAwardedHardcore: a.NumAwardedHardcore || 0,
      };
    });

    achievements.sort((a, b) => (b.earned ? 1 : 0) - (a.earned ? 1 : 0));

    const totalPoints =
      expectedTotal !== undefined &&
      achievementList.length === expectedTotal &&
      allPointsKnown &&
      Number.isSafeInteger(totalSum)
        ? totalSum
        : undefined;
    const earnedPoints =
      expectedEarned !== undefined &&
      earnedEntries === expectedEarned &&
      earnedPointsKnown &&
      Number.isSafeInteger(earnedSum)
        ? earnedSum
        : undefined;

    const result = {
      total,
      earned,
      totalPoints,
      earnedPoints,
      pointsVerified: true as const,
      developer: info.Developer,
      publisher: info.Publisher,
      genre: info.Genre,
      achievements,
    };

    try {
      cache.set(
        cacheKey,
        JSON.stringify({
          timestamp: Date.now(),
          data: result,
          individualPointsVerified: true,
        }),
      );
    } catch {
      cache.clear();
      cache.set(
        cacheKey,
        JSON.stringify({
          timestamp: Date.now(),
          data: result,
          individualPointsVerified: true,
        }),
      );
    }

    return result;
  } catch (error) {
    if (!signal?.aborted) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      console.error(
        `RetroAchievements ${timedOut ? "request timed out" : "request failed"} for game ID ${gameId}`,
      );
    }
    return null;
  }
}
