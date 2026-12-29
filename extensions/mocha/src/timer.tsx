import { Icon, LocalStorage, MenuBarExtra, showHUD } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { useLocalStorage } from "@raycast/utils";
import { key } from "./focus";
export default function Timer() {
  const { value: end, isLoading, removeValue } = useLocalStorage<number>(key);
  const finishing = useRef(false);
  const [settled, setSettled] = useState<number>();
  const expired = end !== undefined && end <= Date.now();
  async function finish(message: string) {
    if (finishing.current) return;
    finishing.current = true;
    try {
      if ((await LocalStorage.getItem<number>(key)) !== end) return;
      await removeValue();
      await showHUD(message);
    } catch {
      await showHUD("Couldn’t end the focus session. Try again.");
    } finally {
      if (expired) setSettled(end);
      finishing.current = false;
    }
  }
  useEffect(() => {
    if (expired) void finish("Focus session complete");
  }, [expired, end]);
  if (expired && settled === end) return null;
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
