import { Icon, LocalStorage, MenuBarExtra, showHUD } from "@raycast/api";
import { useEffect, useState } from "react";
import { key } from "./focus";
export default function Timer() {
  const [end, setEnd] = useState<number>();
  useEffect(() => {
    LocalStorage.getItem<number>(key).then(async (time) => {
      if (time && time <= Date.now()) {
        await LocalStorage.removeItem(key);
        await showHUD("Focus session complete");
      } else setEnd(time);
    });
  }, []);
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
        onAction={async () => {
          await LocalStorage.removeItem(key);
          setEnd(undefined);
          await showHUD("Focus session ended");
        }}
      />
    </MenuBarExtra>
  );
}
