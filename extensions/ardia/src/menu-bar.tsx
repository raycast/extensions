import { Icon, MenuBarExtra, closeMainWindow } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { ardia, call, Profile } from "./lib";

type Win = { id: string; focused?: boolean; profile: string; profileName: string; tabs: { id: string }[] };

export default function Command() {
  const { data, isLoading, revalidate } = useCachedPromise(async () => {
    const [wins, profiles] = await Promise.all([call<Win[]>("windows"), call<Profile[]>("profiles.list")]);
    return { wins, profiles };
  });
  const wins = data?.wins ?? [];
  const focused = wins.find((w) => w.focused) ?? wins[0];
  const tabCount = wins.reduce((n, w) => n + w.tabs.length, 0);
  const done = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      revalidate();
    } catch (e) {
      await showFailureToast(e, { title: "Ardia action failed" });
    }
  };

  return (
    <MenuBarExtra isLoading={isLoading} icon={Icon.Globe} title={focused?.profileName} tooltip="Ardia">
      <MenuBarExtra.Section title={`${tabCount} tabs · ${wins.length} windows`}>
        <MenuBarExtra.Item title="New Tab" icon={Icon.Plus} onAction={() => done(() => ardia(["run", "newTab"]))} />
        <MenuBarExtra.Item
          title="New Window"
          icon={Icon.Window}
          onAction={() => done(() => ardia(["run", "newWindow"]))}
        />
        <MenuBarExtra.Item
          title="New Incognito Window"
          icon={Icon.EyeDisabled}
          onAction={() => done(() => ardia(["run", "newIncognitoWindow"]))}
        />
      </MenuBarExtra.Section>
      {focused && (
        <MenuBarExtra.Section title="Switch Focused Window to Profile">
          {(data?.profiles ?? []).map((p) => (
            <MenuBarExtra.Item
              key={p.id}
              title={p.name}
              icon={p.id === focused?.profile ? Icon.CheckCircle : Icon.Circle}
              onAction={() => done(() => call("windows.switchProfile", { window: focused.id, profile: p.id }))}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section title="New Window in Profile">
        {(data?.profiles ?? []).map((p) => (
          <MenuBarExtra.Item
            key={p.id}
            title={p.name}
            icon={Icon.Window}
            onAction={() => done(() => call("windows.create", { profile: p.id }))}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {wins.map((w) => (
          <MenuBarExtra.Item
            key={w.id}
            title={`${w.profileName} · ${w.tabs.length} tabs · ${w.id}`}
            icon={w.focused ? Icon.Eye : Icon.Window}
            onAction={async () => {
              await call("windows.focus", { window: w.id });
              await closeMainWindow().catch(() => undefined);
            }}
          />
        ))}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
