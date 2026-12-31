import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  List,
  PopToRootType,
  Toast,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";

import * as api from "./api";
import EditAlias from "./edit-alias";
import { formatAPIError } from "./error-handler";
import useAliases from "./useAliases";
import { isDeletedAlias } from "./utils";

import type { Alias } from "./api";

type Filter = "all" | "active" | "inactive" | "deleted";

type AliasSection = {
  aliases: Alias[];
  /**
   * Dropdown filter that shows this section. Omitted for sections that only appear in the "all" view.
   */
  filter?: Exclude<Filter, "all">;
  title: string;
};

const MyAliases = () => {
  const { data: list = [], isLoading, revalidate } = useAliases();
  const navigation = useNavigation();
  const [filter, setFilter] = useState<Filter>("all");

  // In the "all" view pinned aliases move into their own section; under a specific filter they stay listed with their peers.
  const inAllView = filter === "all";
  const pinnedAliases = list.filter((alias) => !isDeletedAlias(alias) && alias.pinned);
  const activeAliases = list.filter((alias) => !isDeletedAlias(alias) && alias.active && !(inAllView && alias.pinned));
  const inactiveAliases = list.filter(
    (alias) => !isDeletedAlias(alias) && !alias.active && !(inAllView && alias.pinned),
  );
  const deletedAliases = list.filter((alias) => isDeletedAlias(alias));

  const sections: AliasSection[] = [
    { aliases: pinnedAliases, title: "Pinned" },
    { aliases: activeAliases, filter: "active", title: "Active" },
    { aliases: inactiveAliases, filter: "inactive", title: "Inactive" },
    { aliases: deletedAliases, filter: "deleted", title: "Deleted" },
  ];

  const visibleSections = (
    filter === "all" ? sections : sections.filter((section) => section.filter === filter)
  ).filter((section) => section.aliases.length > 0);

  return (
    <List
      isLoading={isLoading}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter aliases" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All" value="all" />
          <List.Dropdown.Item title="Active" value="active" />
          <List.Dropdown.Item title="Inactive" value="inactive" />
          <List.Dropdown.Item title="Deleted" value="deleted" />
        </List.Dropdown>
      }
      searchBarPlaceholder="Search emails and descriptions..."
    >
      {visibleSections.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.aliases.map((alias) => {
            const isDeleted = isDeletedAlias(alias);
            const description = alias.description || "";
            const keywords = [alias.email, ...description.split(" ")];

            return (
              <List.Item
                key={alias.id}
                accessories={[
                  ...(!isDeleted && alias.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : []),
                  {
                    icon: Icon.Envelope,
                    text: `${alias.emails_forwarded} | ${alias.emails_blocked}`,
                    tooltip: "Forwarded | Blocked",
                  },
                  {
                    icon: Icon.TextInput,
                    text: `${alias.emails_replied} | ${alias.emails_sent}`,
                    tooltip: "Replied | Sent",
                  },
                  ...alias.recipients.map((recipient) => ({ tag: recipient.email })),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      icon={Icon.Clipboard}
                      title="Copy to Clipboard"
                      onAction={async () => {
                        await Clipboard.copy(alias.email);

                        if (getPreferenceValues<ExtensionPreferences>().closeAfterCopy) {
                          await closeMainWindow({ clearRootSearch: true });
                          await showHUD(alias.email, { popToRootType: PopToRootType.Immediate });
                        } else {
                          await showToast({ style: Toast.Style.Success, title: "Alias copied", message: alias.email });
                        }
                      }}
                    />
                    <Action
                      icon={Icon.Clipboard}
                      title="Paste to Active App"
                      onAction={async () => {
                        await Clipboard.paste(alias.email);
                        await closeMainWindow({ clearRootSearch: true });
                        await showHUD(alias.email, { popToRootType: PopToRootType.Immediate });
                      }}
                    />
                    {!isDeleted && (
                      <Action
                        icon={alias.active ? Icon.XMarkCircle : Icon.CheckCircle}
                        title={alias.active ? "Deactivate" : "Activate"}
                        onAction={async () => {
                          const toast = await showToast({
                            style: Toast.Style.Animated,
                            title: `${alias.active ? "Deactivating" : "Activating"} alias...`,
                          });

                          try {
                            await api.alias.toggle(alias.id, !alias.active);

                            toast.style = Toast.Style.Success;
                            toast.title = `Alias ${alias.active ? "deactivated" : "activated"}`;

                            revalidate();
                          } catch (error) {
                            const formattedError = formatAPIError(error, "Error toggling alias");

                            toast.style = Toast.Style.Failure;
                            toast.title = formattedError.title;
                            toast.message = formattedError.message;
                          }
                        }}
                      />
                    )}
                    {!isDeleted && (
                      <Action
                        icon={Icon.Pin}
                        title={alias.pinned ? "Unpin Alias" : "Pin Alias"}
                        onAction={async () => {
                          const toast = await showToast({
                            style: Toast.Style.Animated,
                            title: `${alias.pinned ? "Unpinning" : "Pinning"} alias...`,
                          });

                          try {
                            await (alias.pinned ? api.alias.unpin(alias.id) : api.alias.pin(alias.id));

                            toast.style = Toast.Style.Success;
                            toast.title = `Alias ${alias.pinned ? "unpinned" : "pinned"}`;

                            revalidate();
                          } catch (error) {
                            const errorTitle = alias.pinned ? "Error unpinning alias" : "Error pinning alias";
                            const formattedError = formatAPIError(error, errorTitle);

                            toast.style = Toast.Style.Failure;
                            toast.title = formattedError.title;
                            toast.message = formattedError.message;
                          }
                        }}
                      />
                    )}
                    {isDeleted && (
                      <Action
                        icon={Icon.ArrowClockwise}
                        title="Restore Alias"
                        onAction={async () => {
                          const toast = await showToast({
                            style: Toast.Style.Animated,
                            title: "Restoring alias...",
                          });

                          try {
                            await api.alias.restore(alias.id);

                            toast.style = Toast.Style.Success;
                            toast.title = "Alias restored";

                            revalidate();
                          } catch (error) {
                            const formattedError = formatAPIError(error, "Error restoring alias");

                            toast.style = Toast.Style.Failure;
                            toast.title = formattedError.title;
                            toast.message = formattedError.message;
                          }
                        }}
                      />
                    )}
                    <Action
                      icon={Icon.Pencil}
                      shortcut={{ key: "enter", modifiers: ["cmd", "shift"] }}
                      title="Edit"
                      onAction={() => {
                        navigation.push(<EditAlias id={alias.id} onEdit={revalidate} />);
                      }}
                    />
                    {!isDeleted && (
                      <Action
                        icon={Icon.Trash}
                        shortcut={{ key: "x", modifiers: ["ctrl"] }}
                        title="Delete Alias"
                        onAction={async () => {
                          const choice = await confirmAlert({
                            message: "You can restore it later from the Deleted section.",
                            title: "Delete alias?",
                          });

                          if (choice) {
                            const toast = await showToast({
                              style: Toast.Style.Animated,
                              title: "Deleting alias...",
                            });

                            try {
                              await api.alias.remove(alias.id);

                              toast.style = Toast.Style.Success;
                              toast.title = "Alias deleted";

                              revalidate();
                            } catch (error) {
                              const formattedError = formatAPIError(error, "Error deleting alias");

                              toast.style = Toast.Style.Failure;
                              toast.title = formattedError.title;
                              toast.message = formattedError.message;
                            }
                          }
                        }}
                      />
                    )}
                  </ActionPanel>
                }
                icon={{
                  source: isDeleted ? Icon.Trash : alias.active ? Icon.CircleProgress100 : Icon.Circle,
                  tintColor: isDeleted ? Color.SecondaryText : alias.active ? Color.Green : Color.Red,
                }}
                keywords={keywords}
                subtitle={description}
                title={alias.email}
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
};

export default MyAliases;
