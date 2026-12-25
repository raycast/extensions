import { Action, ActionPanel, type Application, Color, getApplications, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { NotInstalledError, NotRunningError, send, sendOrOpen, type Mode } from "./agent";
import { PRIVACY_SETTINGS, reportProblem, SETUP_GUIDE } from "./feedback";
import { summarize, type Tone } from "./presentation";

const MODES: Record<Mode, { title: string; subtitle: string }> = {
  calls: { title: "During Calls", subtitle: "Starts when an app uses a microphone" },
  always: { title: "Always", subtitle: "Covers the start of a call, with a small constant delay" },
  off: { title: "Off", subtitle: "macOS lowers other apps as usual" },
};

const TONES: Record<Tone, { source: Icon; tintColor: Color }> = {
  good: { source: Icon.CheckCircle, tintColor: Color.Green },
  idle: { source: Icon.Circle, tintColor: Color.SecondaryText },
  problem: { source: Icon.ExclamationMark, tintColor: Color.Orange },
};

/** Browsers use the microphone from a helper process, such as com.google.Chrome.helper. */
function appName(id: string, apps: Application[]) {
  const main = id.replace(/\.helper.*$/i, "");
  return apps.find((app) => app.bundleId === id || app.bundleId === main)?.name ?? id;
}

export default function Command() {
  // Open the app once, so quitting it while this is on screen does not bring it straight back.
  const mayOpen = useRef(true);
  const missing = useRef(false);
  const busy = useRef(false);
  const { data, error, isLoading, revalidate, mutate } = usePromise(
    async () => {
      const read = mayOpen.current ? sendOrOpen : send;
      mayOpen.current = false;
      busy.current = true;
      try {
        const status = await read();
        missing.current = false;
        return status;
      } catch (problem) {
        if (problem instanceof NotInstalledError) missing.current = true;
        // Only opening the app can tell "not installed" from "not running", so remember the answer.
        throw missing.current && problem instanceof NotRunningError ? new NotInstalledError() : problem;
      } finally {
        busy.current = false;
      }
    },
    [],
    { onError: () => undefined },
  );

  const { data: apps = [] } = usePromise(getApplications);

  useEffect(() => {
    // Opening the app can outlast the interval. A second read would report it as stopped.
    const timer = setInterval(() => {
      if (!busy.current) revalidate();
    }, 2000);
    return () => clearInterval(timer);
  }, [revalidate]);

  async function change(request: Parameters<typeof send>[0]) {
    try {
      await mutate(send(request));
    } catch (problem) {
      await reportProblem(problem);
    }
  }

  if (error) {
    const notInstalled = error instanceof NotInstalledError;
    const stopped = error instanceof NotRunningError;
    const retry = () => {
      mayOpen.current = true;
      if (!busy.current) revalidate();
    };
    return (
      <List searchBarPlaceholder="Search settings">
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={notInstalled || stopped ? error.message : "Quackless had a problem"}
          description={
            notInstalled
              ? "Install the free app once, then come back."
              : stopped
                ? "Open it to continue."
                : error.message
          }
          actions={
            <ActionPanel>
              {notInstalled && <Action.OpenInBrowser title="Open Setup Guide" url={SETUP_GUIDE} />}
              <Action
                title={stopped ? "Open Quackless" : "Try Again"}
                icon={stopped ? Icon.AppWindow : Icon.ArrowClockwise}
                onAction={retry}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const summary = data && summarize(data);
  return (
    <List isLoading={isLoading && !data} searchBarPlaceholder="Search settings">
      {data && summary && (
        <>
          <List.Section title="Now">
            <List.Item
              icon={TONES[summary.tone]}
              title={summary.title}
              subtitle={data.callApps.map((id) => appName(id, apps)).join(", ")}
              actions={
                <ActionPanel>
                  <Action.Open title="Open Privacy Settings" icon={Icon.Lock} target={PRIVACY_SETTINGS} />
                </ActionPanel>
              }
            />
            <List.Item icon={Icon.SpeakerOn} title="Output" subtitle={data.output ?? "None"} />
            <List.Item icon={Icon.Microphone} title="Microphone" subtitle={data.input ?? "None"} />
          </List.Section>
          <List.Section title="Keep Other Apps at Full Volume">
            {(Object.keys(MODES) as Mode[]).map((mode) => (
              <List.Item
                key={mode}
                icon={data.mode === mode ? TONES.good : Icon.Circle}
                title={MODES[mode].title}
                subtitle={MODES[mode].subtitle}
                actions={
                  <ActionPanel>
                    <Action title="Use This Setting" icon={Icon.Check} onAction={() => change({ mode })} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
          <List.Section title="Microphone">
            <List.Item
              icon={data.micLock ? TONES.good : Icon.Circle}
              title="Lock to the Mac Microphone"
              subtitle="Stops Bluetooth headphones switching to muffled call mode"
              actions={
                <ActionPanel>
                  <Action
                    title={data.micLock ? "Unlock Microphone" : "Lock Microphone"}
                    icon={Icon.Microphone}
                    onAction={() => change({ micLock: !data.micLock })}
                  />
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="App">
            <List.Item
              icon={data.menuIcon ? TONES.good : Icon.Circle}
              title="Show Menu Bar Icon"
              actions={
                <ActionPanel>
                  <Action
                    title={data.menuIcon ? "Hide Menu Bar Icon" : "Show Menu Bar Icon"}
                    icon={Icon.AppWindow}
                    onAction={() => change({ menuIcon: !data.menuIcon })}
                  />
                </ActionPanel>
              }
            />
            <List.Item
              icon={data.openAtLogin ? TONES.good : Icon.Circle}
              title="Open at Login"
              actions={
                <ActionPanel>
                  <Action
                    title={data.openAtLogin ? "Do Not Open at Login" : "Open at Login"}
                    icon={Icon.Power}
                    onAction={() => change({ openAtLogin: !data.openAtLogin })}
                  />
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      )}
    </List>
  );
}
