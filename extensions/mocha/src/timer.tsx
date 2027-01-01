import { Icon, MenuBarExtra } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { usePromise } from "@raycast/utils";
import { currentSession, endSession } from "./focus";
export default function Timer() {
  const { data: session, isLoading } = usePromise(currentSession);
  const end = session?.end;
  const finishing = useRef(false);
  const [settled, setSettled] = useState<string>();
  const expired = end !== undefined && end <= Date.now();
  async function finish(message: string) {
    if (finishing.current || !session) return;
    finishing.current = true;
    try {
      const removed = await endSession(session, message);
      if (removed || expired) setSettled(session.key);
    } finally {
      finishing.current = false;
    }
  }
  useEffect(() => {
    if (expired) void finish("Focus session complete");
  }, [expired, session?.key]);
  if (session && settled === session.key) return null;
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
