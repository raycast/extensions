import { Action, ActionPanel, Color, Icon, List, showHUD } from "@raycast/api";
import { editorURL, type EditorTarget } from "./editor";
import { APP_STORE_URL, openEditor, openKommand } from "./launch";
import type { KeyLabelLookup } from "./key-layout-helper";
import {
  formatStep,
  keywordsForSteps,
  tokenizeForKeywords,
  tooltipForStep,
} from "./keymap";
import { KommandShortcut } from "./types";

export function OpenKommandAction() {
  return (
    <Action title="Open Kommand" icon={Icon.AppWindow} onAction={openKommand} />
  );
}

export function AddShortcutAction({ target }: { target: EditorTarget }) {
  if (!editorURL(target)) return null;
  return (
    <Action
      title={
        target.kind === "global"
          ? "Add Global Shortcut"
          : "Add Shortcut for Current App"
      }
      icon={target.kind === "global" ? Icon.Globe : Icon.Plus}
      onAction={() => openEditor(target)}
    />
  );
}

// ── Shared Components ───────────────────────────────────────────────────

export function ShortcutItem({
  shortcut,
  subtitle,
  keyLabels,
  extraKeywords,
}: {
  shortcut: KommandShortcut;
  subtitle?: string;
  keyLabels?: KeyLabelLookup;
  extraKeywords?: string[];
}) {
  const stepTags: List.Item.Accessory[] = shortcut.steps.map((step) => ({
    tag: { value: formatStep(step, keyLabels), color: Color.SecondaryText },
    tooltip: tooltipForStep(step, keyLabels),
  }));

  const accessories: List.Item.Accessory[] = [
    ...(shortcut.isFavorite ? [{ icon: Icon.Star, tooltip: "Favorite" }] : []),
    ...(shortcut.isGlobal
      ? [
          {
            tag: { value: "Global", color: Color.Blue },
            tooltip: "Global Shortcut",
          },
        ]
      : []),
    ...(stepTags.length ? stepTags : [{ tag: "Unavailable" }]),
  ];

  const formatted =
    shortcut.steps.map((step) => formatStep(step, keyLabels)).join(" → ") ||
    "Shortcut unavailable";

  return (
    <List.Item
      title={shortcut.title}
      subtitle={subtitle}
      keywords={[
        ...keywordsForSteps(shortcut.steps, keyLabels),
        ...(shortcut.categoryIsDefault
          ? []
          : tokenizeForKeywords(shortcut.categoryName)),
        ...(extraKeywords ?? []),
      ]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action
            title="Show Shortcut"
            icon={Icon.Keyboard}
            onAction={() => showHUD(formatted)}
          />
          <OpenKommandAction />
        </ActionPanel>
      }
    />
  );
}

export function KommandNotInstalledView() {
  return (
    <List>
      <List.EmptyView
        title="Kommand Not Found"
        description="Install Kommand from the Mac App Store to use this extension."
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title="Open Mac App Store"
              url={APP_STORE_URL}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}

export function KommandSetupView() {
  return (
    <List>
      <List.EmptyView
        title="Open Kommand to Finish Setup"
        description="Kommand is installed, but its shortcut library is not available yet. Open the app once, then come back here."
        actions={
          <ActionPanel>
            <OpenKommandAction />
          </ActionPanel>
        }
      />
    </List>
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────

export interface CategorySection {
  name: string;
  shortcuts: KommandShortcut[];
}

export function groupByCategory(shortcuts: KommandShortcut[]): {
  favorites: KommandShortcut[];
  sections: CategorySection[];
} {
  const favorites = shortcuts.filter((s) => s.isFavorite);

  const categoryMap = new Map<
    string,
    { isDefault: boolean; shortcuts: KommandShortcut[] }
  >();
  for (const s of shortcuts.filter((s) => !s.isFavorite)) {
    const key = s.categoryName;
    if (!categoryMap.has(key)) {
      categoryMap.set(key, { isDefault: s.categoryIsDefault, shortcuts: [] });
    }
    categoryMap.get(key)!.shortcuts.push(s);
  }

  const named: CategorySection[] = [];
  let uncategorized: CategorySection | null = null;

  for (const [name, group] of categoryMap) {
    const section = { name, shortcuts: group.shortcuts };
    if (group.isDefault) {
      uncategorized = section;
    } else {
      named.push(section);
    }
  }

  named.sort((a, b) => a.name.localeCompare(b.name));
  if (uncategorized) {
    named.push(uncategorized);
  }

  return { favorites, sections: named };
}
