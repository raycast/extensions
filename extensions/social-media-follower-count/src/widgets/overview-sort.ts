import { AccountCount, getCountSnapshot } from "../counts";
import { providers } from "../platforms";
import { ConfiguredProfile, isAccount } from "../accounts";

const platformOrder = new Intl.Collator();

enum SortOrder {
  Settings = "profile",
  Platform = "platform",
  HighestFirst = "count-descending",
  LowestFirst = "count-ascending",
}

export function sortEntries(
  entries: ConfiguredProfile[],
  counts: ReadonlyMap<string, AccountCount>,
  order: `${SortOrder}` = SortOrder.Settings,
): ConfiguredProfile[] {
  switch (order) {
    case SortOrder.Platform:
      return entries.toSorted((left, right) => {
        if (isAccount(left) && isAccount(right)) {
          return platformOrder.compare(providers[left.platform].name, providers[right.platform].name);
        }

        return Number(isAccount(right)) - Number(isAccount(left));
      });

    case SortOrder.HighestFirst:
    case SortOrder.LowestFirst: {
      const direction = order === SortOrder.LowestFirst ? 1 : -1;
      return entries.toSorted((left, right) => {
        const leftCount = getCountSnapshot(counts.get(left.key))?.value;
        const rightCount = getCountSnapshot(counts.get(right.key))?.value;
        if (leftCount === undefined || rightCount === undefined) {
          return Number(leftCount === undefined) - Number(rightCount === undefined);
        }

        return direction * (leftCount - rightCount);
      });
    }

    default:
      return entries;
  }
}
