import { Icon, MenuBarExtra, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { appIcon, hubLinks } from "./lib/apps";
import { openCommand } from "./lib/launch";
import { listItems, type Item } from "./lib/corsair";
import { NeedsRepoError } from "./lib/mcp";
import { authorizeSilently, SignInRequiredError } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";

type State = { items: Item[]; signedIn: boolean; needsRepo?: boolean };

// A menu-bar command can't open a sign-in while it refreshes in the background,
// so it only reads with a session that already exists.
async function load(): Promise<State> {
  try {
    await authorizeSilently();
  } catch (err) {
    if (err instanceof SignInRequiredError) return { items: [], signedIn: false };
    throw err;
  }
  try {
    return { items: await listItems(), signedIn: true };
  } catch (err) {
    if (err instanceof NeedsRepoError) return { items: [], signedIn: true, needsRepo: true };
    throw err;
  }
}

const short = (s: string | null, n = 60) => (!s ? "Untitled" : s.length > n ? `${s.slice(0, n)}…` : s);

export default function ItemsNeedingYou() {
  const { data, isLoading, error } = useCachedPromise(load, [], { keepPreviousData: true });
  const items = data?.items ?? [];
  const needsYou = items.filter((i) => i.needsYou);
  const others = items.length - needsYou.length;

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: "extension-icon.png" }}
      title={needsYou.length ? String(needsYou.length) : undefined}
      tooltip={needsYou.length ? `${needsYou.length} Corsair items need you` : "Corsair"}
    >
      {data && !data.signedIn && (
        <MenuBarExtra.Item
          title="Sign In to Corsair"
          icon={Icon.Key}
          onAction={() => openCommand("my-items", "My Items")}
        />
      )}
      {error && !(error instanceof SignInRequiredError) && (
        <MenuBarExtra.Item title="Couldn't reach Corsair" subtitle={error.message.slice(0, 60)} icon={Icon.Warning} />
      )}
      {data?.needsRepo && (
        <MenuBarExtra.Item
          title="Connect a GitHub Repo for To-Dos"
          icon={Icon.Folder}
          onAction={() => open(hubLinks.home)}
        />
      )}
      {data?.signedIn && !data.needsRepo && (
        <MenuBarExtra.Section title={needsYou.length ? "Needs You" : "Nothing needs you"}>
          {needsYou.slice(0, 12).map((item) => (
            <MenuBarExtra.Item
              key={item.id}
              title={short(item.title)}
              icon={item.apps?.[0] ? appIcon(item.apps[0]) : Icon.Circle}
              onAction={() => openCommand("my-items", "My Items")}
            />
          ))}
          {others > 0 && (
            <MenuBarExtra.Item
              title={`${others} more open item${others === 1 ? "" : "s"}`}
              icon={Icon.List}
              onAction={() => openCommand("my-items", "My Items")}
            />
          )}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Search Corsair"
          icon={Icon.MagnifyingGlass}
          shortcut={shortcut(["cmd"], "f")}
          onAction={() => openCommand("search", "Search Corsair")}
        />
        <MenuBarExtra.Item
          title="My Items"
          icon={Icon.CheckList}
          shortcut={shortcut(["cmd"], "i")}
          onAction={() => openCommand("my-items", "My Items")}
        />
        <MenuBarExtra.Item title="Open Corsair" icon={Icon.Globe} onAction={() => open(hubLinks.home)} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
