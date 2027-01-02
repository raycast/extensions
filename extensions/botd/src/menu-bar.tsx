import { Icon, LaunchType, MenuBarExtra, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";
import { readShell, withBotd } from "./botd.ts";
import { socketPath } from "./live.ts";
import type { ShellSnapshot } from "./protocol/types.ts";
import { byActivity } from "./shell.ts";
import { decisionTitle } from "./views.tsx";

// Raycast runs this command every minute and stops it once it renders, so
// it reads the shell once rather than holding a subscription open.
export default function MenuBar() {
  const [state, setState] = useState<{ shell?: ShellSnapshot; error?: Error }>();
  useEffect(() => {
    withBotd(socketPath(), readShell).then(
      (shell) => setState({ shell }),
      (error: Error) => setState({ error }),
    );
  }, []);
  const shell = state?.shell;
  const running = shell?.threads.filter((t) => !t.archived && t.status === "running").sort(byActivity) ?? [];
  const waiting = shell?.decisions ?? [];
  const title = waiting.length ? `${waiting.length}` : running.length ? `${running.length}` : undefined;
  const open = (name: string) => launchCommand({ name, type: LaunchType.UserInitiated });
  return (
    <MenuBarExtra
      isLoading={!state}
      icon={waiting.length ? Icon.Bell : Icon.Terminal}
      title={title}
      tooltip={state?.error ? state.error.message : `${running.length} running, ${waiting.length} waiting`}
    >
      {state?.error && <MenuBarExtra.Item title={state.error.message} />}
      <MenuBarExtra.Section title="Waiting on you">
        {waiting.map((d) => (
          <MenuBarExtra.Item
            key={d.request}
            icon={Icon.ExclamationMark}
            title={decisionTitle(d.details)}
            onAction={() => open("decisions")}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section title="Running">
        {running.map((t) => (
          <MenuBarExtra.Item
            key={t.id}
            icon={Icon.CircleProgress50}
            title={t.title}
            onAction={() => open("sessions")}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Sessions" onAction={() => open("sessions")} />
        <MenuBarExtra.Item title="New Session" onAction={() => open("new-session")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
