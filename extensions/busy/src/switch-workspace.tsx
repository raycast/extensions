import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  open,
  popToRoot,
  showHUD,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { ensureDefaultOffice, getActiveOffice, markUsed, switchOffice } from "./lib/busy";
import { BUSY_APP_URL, Office, timelineUrl } from "./lib/config";
import { ensureOffices } from "./lib/offices";
import { loadDatabase, setDefaultOffice, updateDatabase } from "./lib/store";

async function loadState() {
  const [offices, active] = await Promise.all([ensureOffices(), getActiveOffice().catch(() => undefined)]);
  const defaultOffice = await ensureDefaultOffice(active?.id);
  return { offices, active, defaultId: defaultOffice?.id ?? (await loadDatabase()).defaultOfficeId };
}

export default function SwitchWorkspace() {
  useEffect(markUsed, []);
  const { data, isLoading, error, revalidate } = usePromise(loadState);
  const active = data?.active;
  const offices = [...(data?.offices ?? [])].sort(
    (a, b) => Number(b.id === active?.id) - Number(a.id === active?.id) || a.name.localeCompare(b.name, "nb"),
  );

  async function switchTo(office: Office, openAfter: boolean) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Switching to ${office.name}…` });
    try {
      await switchOffice(office);
      if (openAfter) await open(BUSY_APP_URL);
      toast.hide();
      await showHUD(`Busy workspace: ${office.name}`);
      await popToRoot();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not switch workspace";
      toast.message = e instanceof Error ? e.message : String(e);
      revalidate();
    }
  }

  async function makeDefault(office: Office) {
    await updateDatabase((db) => setDefaultOffice(db, office.id));
    await showToast({ style: Toast.Style.Success, title: `Default office: ${office.name}` });
    revalidate();
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Switch Busy workspace…">
      {error && <List.EmptyView icon={Icon.Warning} title="Could not reach Busy" description={error.message} />}
      {offices.map((office) => {
        const isActive = office.id === active?.id;
        const isDefault = office.id === data?.defaultId;
        const accessories: List.Item.Accessory[] = [
          ...(isDefault ? [{ tag: { value: "Default", color: Color.Blue } }] : []),
          ...(isActive ? [{ tag: { value: "Active", color: Color.Green } }] : []),
        ];
        return (
          <List.Item
            key={office.id}
            title={office.name}
            icon={isActive ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Building}
            subtitle={`Workspace ${office.id} · your user ${office.myUserId}`}
            accessories={accessories}
            actions={
              <ActionPanel>
                {!isActive && (
                  <Action title="Switch Workspace" icon={Icon.Switch} onAction={() => switchTo(office, false)} />
                )}
                <Action title="Switch and Open Busy" icon={Icon.Globe} onAction={() => switchTo(office, true)} />
                <Action
                  title="Switch and Open My Profile"
                  icon={Icon.PersonCircle}
                  onAction={async () => {
                    await switchOffice(office);
                    await open(timelineUrl(office.id, office.myUserId));
                    await popToRoot();
                  }}
                />
                {!isDefault && (
                  <Action
                    title="Set as Default Office"
                    icon={Icon.Star}
                    shortcut={{ modifiers: ["cmd"], key: "d" } satisfies Keyboard.Shortcut}
                    onAction={() => makeDefault(office)}
                  />
                )}
                <Action.CopyToClipboard title="Copy Office ID" content={`ID / ${office.id}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
