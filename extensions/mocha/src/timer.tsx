import { Icon, MenuBarExtra } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { useLocalStorage } from "@raycast/utils";
import { key, endSession } from "./focus";
export default function Timer() {
  const { value: end, isLoading } = useLocalStorage<number>(key);
  const finishing = useRef(false);
  const [settled, setSettled] = useState<number>();
  const expired = end !== undefined && end <= Date.now();
  async function finish(message: string) {
    if (finishing.current || end === undefined) return;
    finishing.current = true;
    try {
      const removed = await endSession(end, message);
      if (removed || expired) setSettled(end);
    } finally {
      finishing.current = false;
    }
  }
  useEffect(() => {
    if (expired) void finish("Focus session complete");
  }, [expired, end]);
  if (end !== undefined && settled === end) return null;
  if (isLoading || expired) return <MenuBarExtra icon={Icon.Clock} isLoading />;
  if (!end) return null;
  const minutes = Math.ceil((end - Date.now()) / 60000);
  return (
    <MenuBarExtra
      icon={Icon.Clock}
      title={minutes + "m"}
      tooltip="Mocha focus timer"
    >
      <MenuBarExtra.Item
        title={
          "Focus until " +
          new Date(end).toLocaleTimeString(undefined, {
            hour: "numeric",
            minute: "2-digit",
          })
        }
      />
      <MenuBarExtra.Item
        title="End Session"
        onAction={() => finish("Focus session ended")}
      />
    </MenuBarExtra>
  );
}
