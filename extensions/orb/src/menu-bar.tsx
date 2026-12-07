import { Icon, MenuBarExtra } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { selectSpace, selectTab } from "./orb";
import { numbered } from "./titles";
import { perform, spaces } from "./run";

const shown = 40;

const go = (script: string, goneTitle: string, ...args: string[]) =>
  perform(script, goneTitle, ...args).catch((error) => showFailureToast(error, { title: "Orb could not do that" }));

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(spaces);
  return (
    <MenuBarExtra icon={{ source: "orb.png" }} tooltip="Orb Spaces and tabs" isLoading={isLoading}>
      {error ? <MenuBarExtra.Item title="Could not reach Orb" /> : null}
      {typeof data === "string" ? <MenuBarExtra.Item title={data} /> : null}
      {Array.isArray(data) && data.length === 0 ? (
        <MenuBarExtra.Item title="Orb's Spaces changed while reading" />
      ) : null}
      {error || typeof data === "string" || data?.length === 0 ? (
        <MenuBarExtra.Item title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
      ) : null}
      {(typeof data === "string" ? [] : (data ?? [])).map((space) => (
        <MenuBarExtra.Submenu key={space.id} title={space.name} icon={space.current ? Icon.CheckCircle : Icon.Circle}>
          <MenuBarExtra.Item
            title="Switch to Space"
            icon={Icon.Switch}
            onAction={() => go(selectSpace, "That Space is no longer there", space.id)}
          />
          <MenuBarExtra.Section>
            {numbered(space.tabs.slice(0, shown)).map(({ tab, title }) => (
              <MenuBarExtra.Item
                key={tab.id}
                title={title}
                tooltip={tab.url}
                onAction={() => go(selectTab, "That tab is no longer there", space.id, tab.id)}
              />
            ))}
          </MenuBarExtra.Section>
        </MenuBarExtra.Submenu>
      ))}
    </MenuBarExtra>
  );
}
