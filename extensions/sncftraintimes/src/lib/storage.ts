import { LaunchType, LocalStorage, launchCommand } from "@raycast/api";
import { FollowedTrain, Journey, STORAGE_FOLLOWED_KEY, STORAGE_JOURNEYS_KEY } from "../types";
import { sameJourney } from "./trains";

// Unreadable JSON throws instead of returning [], so the next save cannot wipe the stored data
async function read<T>(key: string): Promise<T[]> {
  return JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]");
}

async function write<T>(key: string, items: T[]): Promise<void> {
  await LocalStorage.setItem(key, JSON.stringify(items));
  if (key === STORAGE_FOLLOWED_KEY) {
    // Update the menu bar now rather than at its next 5-minute run; fails when the user turned it off
    launchCommand({ name: "followed-trains", type: LaunchType.Background }).catch(() => undefined);
  }
}

const sameTrain = (a: FollowedTrain, b: FollowedTrain) => sameJourney(a, b) && a.departureTime === b.departureTime;

export function getJourneys(): Promise<Journey[]> {
  return read<Journey>(STORAGE_JOURNEYS_KEY);
}

export async function addJourney(journey: Journey): Promise<void> {
  const journeys = await getJourneys();
  if (journeys.some((j) => sameJourney(j, journey))) return;
  await write(STORAGE_JOURNEYS_KEY, [...journeys, journey]);
}

export async function deleteJourney(journey: Journey): Promise<void> {
  const followed = await getFollowedTrains();
  await write(
    STORAGE_FOLLOWED_KEY,
    followed.filter((t) => !sameJourney(t, journey)),
  );
  await write(
    STORAGE_JOURNEYS_KEY,
    (await getJourneys()).filter((j) => !sameJourney(j, journey)),
  );
}

export function getFollowedTrains(): Promise<FollowedTrain[]> {
  return read<FollowedTrain>(STORAGE_FOLLOWED_KEY);
}

export async function followTrain(train: FollowedTrain): Promise<void> {
  const followed = await getFollowedTrains();
  if (followed.some((t) => sameTrain(t, train))) return;
  await write(STORAGE_FOLLOWED_KEY, [...followed, train]);
}

export async function unfollowTrain(train: FollowedTrain): Promise<void> {
  await write(
    STORAGE_FOLLOWED_KEY,
    (await getFollowedTrains()).filter((t) => !sameTrain(t, train)),
  );
}
