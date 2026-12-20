import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readComponent = (file: string) => readFileSync(resolve(process.cwd(), "src/components", file), "utf8");

describe("UI recovery and notification guards (COR-08 / COR-09)", () => {
  it("keeps the searchable List mounted on errors in RecordList and SearchOdoo", () => {
    for (const file of ["RecordList.tsx", "SearchOdoo.tsx"]) {
      const source = readComponent(file);
      expect(source).not.toContain("ErrorView");
      expect(source).toContain("onSearchTextChange");
      expect(source).toContain("searchText={searchText}");
      expect(source).toContain("<List");
    }
  });

  it("shows success toasts in Model Settings only when persistence succeeds", () => {
    const source = readComponent("ModelSettingsView.tsx");
    expect(source).toContain("Promise<boolean>");
    expect(source).toContain("if (saved)");
    expect(source).not.toMatch(/await persist\(next\);\s*showToast/);
    expect(source).not.toMatch(/await persist\(defaultModelSettings\(\)\);\s*showToast/);
  });
});

describe("Settings navigation guards", () => {
  it("keeps configuration menus only in the top-level Odoo Explorer Configuration command", () => {
    const search = readComponent("SearchOdoo.tsx");
    expect(search).not.toContain('<List.Section title="Settings"');

    const settings = readComponent("ConfigurationView.tsx");
    expect(settings).toContain('title="Model Settings"');
    expect(settings).toContain('title="Manage Profiles"');
    expect(settings).toContain('title="Extension Preferences"');

    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
      commands: Array<{ name: string }>;
    };
    const names = pkg.commands.map((command) => command.name);
    expect(names).toContain("configuration");
    expect(names).not.toContain("settings");
    expect(names).not.toContain("model-settings");
    expect(names).not.toContain("manage-profiles");
    expect(names).not.toContain("search-crm-leads");
    expect(names).not.toContain("search-project-tasks");
    expect(names).not.toContain("search-helpdesk-tickets");
    expect(names).toEqual([
      "search-odoo",
      "search-contacts",
      "search-products",
      "search-sale-orders",
      "search-invoices",
      "search-purchase-orders",
      "configuration",
    ]);
  });

  it("exposes Open Extension Preferences without overriding Raycast's reserved shortcut", () => {
    for (const file of [
      "SearchOdoo.tsx",
      "RecordList.tsx",
      "RecordListItem.tsx",
      "ErrorView.tsx",
      "ModelSettingsView.tsx",
      "ProfileSwitcher.tsx",
      "ConfigurationView.tsx",
    ]) {
      const source = readComponent(file);
      expect(source).toContain("Open Extension Preferences");
      expect(source).not.toContain("OPEN_PREFERENCES_SHORTCUT");
    }
  });
});

describe("Menu quicklink guard", () => {
  it("offers Save as Quicklink on menu search results", () => {
    const source = readComponent("SearchOdoo.tsx");
    expect(source).toContain("Action.CreateQuicklink");
    expect(source).toContain("Save as Quicklink");
    expect(source).toContain("quicklink={{ name: menu.path, link: url");
  });
});

describe("Store UI/UX guards", () => {
  it("does not override navigation titles on root commands", () => {
    expect(readComponent("SearchOdoo.tsx")).not.toContain("navigationTitle");
    expect(readComponent("ConfigurationView.tsx")).not.toContain("navigationTitle");
    expect(readComponent("RecordList.tsx")).toContain("pushed ?");
  });

  it("uses icons consistently on copy actions", () => {
    for (const file of ["RecordListItem.tsx", "RecordDetail.tsx", "SearchOdoo.tsx"]) {
      const source = readComponent(file);
      const copies = source.match(/<Action\.CopyToClipboard[^>]*>/g) ?? [];
      for (const copy of copies) {
        expect(copy).toContain("icon={Icon.CopyClipboard}");
      }
    }
  });
});
