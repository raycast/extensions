import { Color, Icon, type List } from "@raycast/api";
import type { GitStatus } from "./git";

export function gitAccessories(status?: GitStatus): List.Item.Accessory[] {
  if (!status) return [];
  const { branch, ahead, behind, conflicts, changes } = status;
  const label = branch.length > 22 ? branch.slice(0, 10) + "…" + branch.slice(-10) : branch;
  const items: List.Item.Accessory[] = [{ icon: Icon.GitBranch, text: label, tooltip: branch }];
  if (ahead || behind) {
    items.push({
      text: [ahead && "↑" + ahead, behind && "↓" + behind].filter(Boolean).join(" "),
      tooltip: `${ahead} ahead and ${behind} behind the local upstream reference`,
    });
  }
  if (conflicts) {
    items.push({
      tag: { value: `${conflicts} conflict${conflicts === 1 ? "" : "s"}`, color: Color.Red },
      tooltip: `${conflicts} of ${changes} changes have conflicts`,
    });
  } else if (changes) {
    items.push({
      tag: { value: `${changes} change${changes === 1 ? "" : "s"}`, color: Color.Orange },
      tooltip: "Includes staged, unstaged, and untracked changes",
    });
  } else {
    items.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Clean working tree" });
  }
  return items;
}
