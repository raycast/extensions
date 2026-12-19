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

import type { Alias } from "./api";

type Filter = "all" | "active" | "inactive" | "deleted";

type AliasSection = {
  aliases: Alias[];
  filter: Exclude<Filter, "all">;
  title: string;
};

const MyAliases = () => {
  const { data: list = [], isLoading, revalidate } = useAliases();
  const navigation = useNavigation();
  const [filter, setFilter] = useState<Filter>("all");

  const activeAliases = list.filter((alias) => !alias.deleted_at && alias.active);
  const inactiveAliases = list.filter((alias) => !alias.deleted_at && !alias.active);
  const deletedAliases = list.filter((alias) => Boolean(alias.deleted_at));

  const sections: AliasSection[] = [
    { aliases: activeAliases, filter: "active", title: "Active" },
    { aliases: inactiveAliases, filter: "inactive", title: "Inactive" },
    { aliases: deletedAliases, filter: "deleted", title: "Deleted" },
  ];

  const visibleSections = filter === "all" ? sections : sections.filter((section) => section.filter === filter);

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
        <List.Section key={section.filter} title={section.title}>
          {section.aliases.map((alias) => {
            const isDeleted = Boolean(alias.deleted_at);
            const description = alias.description || "";
            const keywords = [alias.email, ...description.split(" ")];

            return (
              <List.Item
                key={alias.id}
                accessories={[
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
                            title: `${alias.active ? "Deactivating" : "Activing"} alias...`,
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
                            message: "You can restore the alias in the dashboard.",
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
                  source: alias.active ? Icon.CircleProgress100 : Icon.Circle,
                  tintColor: alias.active ? Color.Green : Color.Red,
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
