import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { installedApplications, applicationName } from "./applications.ts";
import { changeGroups } from "./groups.ts";
import { protectApps } from "./keep-list.ts";
import { identifierKey, normalizeIdentifiers } from "./lib/identifiers.ts";
import type { AppGroup } from "./lib/groups.ts";
import type { Duration } from "./lib/rules.ts";

/**
 * Fields submitted by the shared app picker. Group edits use a name and protection edits
 * use a duration.
 */
type Selection = { apps: string[]; name?: string; duration?: string };
/**
 * Edit a saved group or start with selected senders, including identifiers unavailable
 * through Launch Services.
 */
interface EditorProps {
  mode: "group" | "protection";
  group?: AppGroup;
  selected?: string[];
  available: string[];
}

/** Include waiting senders and stored members even when the app is not installed locally. */
export function AppSelection({
  mode,
  group,
  selected,
  available,
}: EditorProps): React.JSX.Element {
  const { pop } = useNavigation();
  const { data, isLoading } = usePromise(installedApplications);
  const defaults = group?.apps ?? selected ?? [];
  const choices = normalizeIdentifiers([
    ...defaults,
    ...available,
    ...[...(data?.values() ?? [])].map((a) => a.bundleId),
  ]);
  const candidates = choices
    .map((id) => {
      const app = data?.get(identifierKey(id));
      return {
        id,
        title: data ? applicationName(data, id) : id,
        icon: app?.path ? { fileIcon: app.path } : Icon.AppWindow,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
  const groupMode = mode === "group";
  const title = groupMode
    ? group
      ? "Edit Group"
      : "New Group"
    : "Protect Apps";

  /**
   * Reject selections outside the rendered catalog and pop the form only after
   * persistence succeeds.
   */
  async function submit(values: Selection): Promise<boolean> {
    try {
      if (
        !Array.isArray(values.apps) ||
        values.apps.length === 0 ||
        values.apps.some((id) => !choices.includes(id))
      )
        throw new Error("Choose one or more apps from the list.");
      if (groupMode) {
        await changeGroups({
          kind: "save",
          group,
          name: values.name ?? "",
          apps: values.apps,
        });
      } else {
        const duration = values.duration;
        if (
          duration !== "hour" &&
          duration !== "always" &&
          duration !== "tomorrow"
        )
          throw new Error("Choose a duration.");
        await protectApps(values.apps, duration);
      }
      pop();
      await showToast({
        style: Toast.Style.Success,
        title: groupMode ? "Group saved" : "Protection updated",
      });
      return true;
    } catch (error) {
      await showFailureToast(error, {
        title: groupMode
          ? "Could not save this group"
          : "Could not protect these apps",
      });
      return false;
    }
  }
  return (
    <Form
      navigationTitle={title}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={groupMode ? "Save Group" : "Protect Apps"}
            icon={groupMode ? Icon.Layers : Icon.Shield}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      {groupMode && (
        <Form.TextField
          id="name"
          title="Group name"
          placeholder="Work updates"
          defaultValue={group?.name}
          autoFocus
        />
      )}
      <Form.TagPicker
        id="apps"
        title="Apps"
        placeholder="Search by app name…"
        defaultValue={defaults}
      >
        {candidates.map((item) => (
          <Form.TagPicker.Item
            key={item.id}
            value={item.id}
            title={item.title}
            icon={item.icon}
          />
        ))}
      </Form.TagPicker>
      {!groupMode && (
        <Form.Dropdown id="duration" title="Protect for" defaultValue="hour">
          <Form.Dropdown.Item value="hour" title="One Hour" />
          <Form.Dropdown.Item value="tomorrow" title="Until Tomorrow" />
          <Form.Dropdown.Item value="always" title="Always" />
        </Form.Dropdown>
      )}
      <Form.Description
        text={
          groupMode
            ? "Group clears always respect protection. Choose a favorite in Notification Groups for one-key clearing."
            : "Existing protection is extended where needed. Longer rules stay in place."
        }
      />
    </Form>
  );
}

/**
 * Extend protections together in one locked edit. A failed write leaves the calling view
 * available for retry.
 */
export async function protectSelection(
  ids: string[],
  duration: Exclude<Duration, "remove">,
  refresh: () => void,
): Promise<void> {
  try {
    await protectApps(ids, duration);
    await showToast({
      style: Toast.Style.Success,
      title: `Protected ${ids.length} app${ids.length === 1 ? "" : "s"}`,
    });
    refresh();
  } catch (error) {
    await showFailureToast(error, { title: "Could not protect selected apps" });
  }
}
