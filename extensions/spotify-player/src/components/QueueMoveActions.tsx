import { Action, Icon } from "@raycast/api";
import { MoveQueueDown, MoveQueueEnd, MoveQueueNext, MoveQueueUp } from "../shortcuts/shortcuts";

export function QueueMoveActions({
  index,
  count,
  onMove,
}: {
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
}) {
  if (count < 2) return null;
  return (
    <>
      {index > 0 && (
        <Action icon={Icon.ArrowUp} title="Move up" shortcut={MoveQueueUp} onAction={() => onMove(index, index - 1)} />
      )}
      {index + 1 < count && (
        <Action
          icon={Icon.ArrowDown}
          title="Move Down"
          shortcut={MoveQueueDown}
          onAction={() => onMove(index, index + 1)}
        />
      )}
      {index > 0 && (
        <Action
          icon={Icon.ArrowUpCircle}
          title="Move to Next"
          shortcut={MoveQueueNext}
          onAction={() => onMove(index, 0)}
        />
      )}
      {index + 1 < count && (
        <Action
          icon={Icon.ArrowDownCircle}
          title="Move to End"
          shortcut={MoveQueueEnd}
          onAction={() => onMove(index, count - 1)}
        />
      )}
    </>
  );
}
