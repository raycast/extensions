import { Icon, Image, LaunchType, MenuBarExtra, getPreferenceValues, launchCommand, open } from "@raycast/api";
import { getAccessKeyScope, useWriteAccess } from "./access-control";
import { getObjectDisplayTitle } from "./display-title";
import { getMymindObjectUrl, getObjectIcon, getObjectUrl } from "./helpers";
import { getObjectKind } from "./object-kind";
import { usePinnedObjects } from "./use-pins";

async function openCommand(name: "save-to-mymind" | "search-mymind" | "search-spaces" | "top-of-mind") {
  await launchCommand({ name, type: LaunchType.UserInitiated });
}

export default function MymindMenuBarCommand() {
  const { accessKeyId, accessKeySecret, accessLevel } = getPreferenceValues<Preferences>();
  const canWrite = useWriteAccess(accessLevel, getAccessKeyScope(accessKeyId, accessKeySecret));
  const { objects, isLoading, error, refresh } = usePinnedObjects();

  return (
    <MenuBarExtra icon={{ source: "mymind-menu-bar.svg" } as Image.ImageLike} tooltip="mymind" isLoading={isLoading}>
      {canWrite ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item icon={Icon.Plus} title="Save to mymind" onAction={() => openCommand("save-to-mymind")} />
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section title="Top of Mind">
        {objects.map((item) => {
          const link = getObjectKind(item) === "link" ? getObjectUrl(item) : undefined;
          return (
            <MenuBarExtra.Item
              key={item.id}
              icon={getObjectIcon(item)}
              title={getObjectDisplayTitle(item)}
              onAction={() => open(link ?? getMymindObjectUrl(item.id))}
            />
          );
        })}
        {error ? <MenuBarExtra.Item icon={Icon.ArrowClockwise} title="Retry Loading Pins" onAction={refresh} /> : null}
        <MenuBarExtra.Item title="Show Top of Mind…" onAction={() => openCommand("top-of-mind")} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          icon={Icon.MagnifyingGlass}
          title="Search mymind"
          onAction={() => openCommand("search-mymind")}
        />
        <MenuBarExtra.Item icon={Icon.Circle} title="Search Spaces" onAction={() => openCommand("search-spaces")} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.Globe} title="Open mymind" onAction={() => open("https://access.mymind.com")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
