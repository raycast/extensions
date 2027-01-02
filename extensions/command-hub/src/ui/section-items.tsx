import { Action, ActionPanel, Alert, confirmAlert, Icon, List, Keyboard } from "@raycast/api";
import { useMemo } from "react";
import { deleteItem, moveItem, moveItemToSection, toggleItemFavorite, updateItem } from "../domain/operations";
import { itemIsFavorite } from "../domain/favorites";
import { itemTargetKey } from "../domain/catalog";
import { sectionItems, sortSections } from "../domain/order";
import type { Catalog } from "../domain/catalog";
import type { HubConfig, HubItem, HubSection, ItemDraft } from "../domain/types";
import { ItemForm } from "./item-form";
import { resolveItemIcon } from "./icons";
import { itemLaunchTarget, launchItem, revealItem } from "../launch/open-item";
import { showError, showSuccess } from "./toast";

interface SectionItemsProps {
  section: HubSection;
  config: HubConfig;
  catalog: Catalog;
  updateConfig: (next: HubConfig | ((current: HubConfig) => HubConfig)) => Promise<void>;
}

export function SectionItems({ section, config, catalog, updateConfig }: SectionItemsProps) {
  const items = useMemo(() => sectionItems(config.items, section.id), [config, section.id]);
  const otherSections = useMemo(
    () => sortSections(config.sections.filter((candidate) => candidate.id !== section.id)),
    [config],
  );

  async function handleOpen(item: HubItem) {
    try {
      await launchItem(item, catalog);
    } catch (error) {
      await showError("Could not open item", error);
    }
  }

  async function handleReveal(item: HubItem) {
    try {
      await revealItem(item, catalog);
    } catch (error) {
      await showError("Could not reveal item", error);
    }
  }

  async function handleUpdateItem(itemId: string, draft: ItemDraft) {
    if (!config) throw new Error("The configuration is not loaded.");
    await updateConfig((current) => updateItem(current, itemId, draft));
    await showSuccess("Item updated");
  }

  async function handleMoveItem(item: HubItem, sectionId: string) {
    try {
      await updateConfig((current) => moveItemToSection(current, item.id, sectionId));
      await showSuccess("Item moved");
    } catch (error) {
      await showError("Could not move item", error);
    }
  }

  async function handleReorderItem(item: HubItem, direction: "up" | "down") {
    try {
      await updateConfig((current) => moveItem(current, item.id, direction));
    } catch (error) {
      await showError("Could not reorder item", error);
    }
  }

  async function handleToggleFavorite(item: HubItem) {
    try {
      await updateConfig((current) => toggleItemFavorite(current, item.type, itemTargetKey(item)));
    } catch (error) {
      await showError("Could not update favorites", error);
    }
  }

  async function handleDeleteItem(item: HubItem) {
    const confirmed = await confirmAlert({
      icon: Icon.Trash,
      title: `Delete "${item.title}"?`,
      message: "The item will be removed from Command Hub. This cannot be undone.",
      primaryAction: { title: "Delete Item", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) return;
    try {
      await updateConfig((current) => deleteItem(current, item.id));
      await showSuccess("Item deleted");
    } catch (error) {
      await showError("Could not delete item", error);
    }
  }

  function rowSubtitle(item: HubItem): string | undefined {
    if (item.type === "raycast-command") return item.target.extensionTitle ?? item.target.extensionName ?? undefined;
    if (item.description.trim()) return item.description;
    return undefined;
  }

  return (
    <List navigationTitle={section.title} searchBarPlaceholder={`Search ${section.title} items...`}>
      {items.map((item) => {
        const index = items.indexOf(item);
        const favorite = itemIsFavorite(config, item);
        return (
          <List.Item
            key={item.id}
            title={item.title}
            subtitle={rowSubtitle(item)}
            icon={resolveItemIcon(item, catalog)}
            accessories={favorite ? [{ icon: Icon.Star }] : undefined}
            actions={
              <ActionPanel>
                <Action title="Open" icon={Icon.Play} onAction={() => void handleOpen(item)} />
                <Action.Push
                  title="Edit Item"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={
                    <ItemForm
                      config={config}
                      catalog={catalog}
                      item={item}
                      onSubmit={(draft) => handleUpdateItem(item.id, draft)}
                    />
                  }
                />
                <Action
                  title={favorite ? "Remove from Favorites" : "Add to Favorites"}
                  icon={favorite ? Icon.StarDisabled : Icon.Star}
                  shortcut={Keyboard.Shortcut.Common.Save}
                  onAction={() => void handleToggleFavorite(item)}
                />
                {otherSections.length > 0 && (
                  <ActionPanel.Submenu title="Move to Section" icon={Icon.ArrowRight}>
                    {otherSections.map((candidate) => (
                      <Action
                        key={candidate.id}
                        title={candidate.title}
                        icon={Icon.Folder}
                        onAction={() => void handleMoveItem(item, candidate.id)}
                      />
                    ))}
                  </ActionPanel.Submenu>
                )}
                <ActionPanel.Section>
                  {index > 0 && (
                    <Action
                      title="Move up"
                      icon={Icon.ArrowUp}
                      shortcut={Keyboard.Shortcut.Common.MoveUp}
                      onAction={() => void handleReorderItem(item, "up")}
                    />
                  )}
                  {index < items.length - 1 && (
                    <Action
                      title="Move Down"
                      icon={Icon.ArrowDown}
                      shortcut={Keyboard.Shortcut.Common.MoveDown}
                      onAction={() => void handleReorderItem(item, "down")}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Launch Link"
                    icon={Icon.Link}
                    content={itemLaunchTarget(item)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  {item.type !== "url" && (
                    <Action
                      title="Show in Finder"
                      icon={Icon.Finder}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                      onAction={() => void handleReveal(item)}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Delete Item"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => void handleDeleteItem(item)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
      {items.length === 0 && (
        <List.EmptyView
          icon={Icon.Folder}
          title={`${section.title} is empty`}
          description="Add items from the catalog or create them manually."
        />
      )}
    </List>
  );
}
