import {
  Action,
  ActionPanel,
  Alert,
  type Application,
  Color,
  confirmAlert,
  environment,
  Form,
  getApplications,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  deleteCategory,
  duplicateCategory,
  findPresetsUsingCategory,
  loadCatalog,
  saveCategory,
} from "./lib/catalog.ts";
import type { Category } from "./lib/types.ts";
import { parseSitesText } from "./lib/validate.ts";
import { drainLocalEventsSilently, showErrorToast } from "./ui/raycast.ts";
import { RuleFields } from "./ui/RuleFields.tsx";
import { PromptCategoryForm } from "./ui/PromptCategoryForm.tsx";

function CategoryFormView({
  initial,
  applications,
  catalogRev,
  onSaved,
}: {
  initial?: Category;
  applications: Application[];
  catalogRev: number;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState(initial?.name ?? "");
  const [apps, setApps] = useState<string[]>(initial ? [...initial.apps] : []);
  const [sitesText, setSitesText] = useState(initial ? initial.sites.join("\n") : "");
  const [nameError, setNameError] = useState<string | undefined>();
  const [sitesError, setSitesError] = useState<string | undefined>();

  const handleSubmit = async () => {
    setNameError(undefined);
    setSitesError(undefined);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 120) {
      setNameError("Enter a category name (1-120 characters).");
      return;
    }

    const parsedSites = parseSitesText(sitesText);
    if (parsedSites.invalid.length > 0) {
      setSitesError(`Invalid website pattern: ${parsedSites.invalid[0]}`);
      return;
    }

    try {
      await saveCategory(
        environment.supportPath,
        {
          id: initial?.id,
          name: trimmedName,
          apps,
          sites: parsedSites.sites,
        },
        catalogRev,
      );
      await showToast({
        style: Toast.Style.Success,
        title: initial ? "Category Updated" : "Category Created",
        message: trimmedName,
      });
      onSaved();
      pop();
    } catch (err) {
      await showErrorToast("Could Not Save Category", (err as Error).message);
    }
  };

  return (
    <Form
      navigationTitle={initial ? `Edit Category: ${initial.name}` : "Create Focus Category"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={initial ? "Save Category" : "Create Category"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Category Name"
        placeholder="Writing Tools"
        value={name}
        error={nameError}
        onChange={(v) => {
          setName(v);
          setNameError(undefined);
        }}
      />
      <RuleFields
        applications={applications}
        apps={apps}
        onAppsChange={setApps}
        sitesText={sitesText}
        onSitesTextChange={(v) => {
          setSitesText(v);
          setSitesError(undefined);
        }}
        sitesError={sitesError}
      />
    </Form>
  );
}

export default function ManageFocusCategoriesCommand() {
  const { push } = useNavigation();
  const { data, isLoading, revalidate } = usePromise(async () => {
    await drainLocalEventsSilently();
    const [catalog, applications] = await Promise.all([loadCatalog(environment.supportPath), getApplications()]);
    return { catalog, applications };
  });

  const catalog = data?.catalog;
  const applications = data?.applications ?? [];

  const handleDuplicate = async (cat: Category) => {
    try {
      const { category } = await duplicateCategory(environment.supportPath, cat.id);
      await showToast({ style: Toast.Style.Success, title: "Category Duplicated", message: category.name });
      revalidate();
    } catch (err) {
      await showErrorToast("Could Not Duplicate Category", (err as Error).message);
    }
  };

  const handleDelete = async (cat: Category) => {
    if (!catalog) return;
    const affected = findPresetsUsingCategory(catalog, cat.id);
    const affectedMsg =
      affected.length > 0
        ? `This will also remove it from saved presets: ${affected.map((p) => p.name).join(", ")}. Active sessions stay frozen.`
        : "This custom category will be permanently deleted.";

    const confirmed = await confirmAlert({
      title: `Delete "${cat.name}"?`,
      message: affectedMsg,
      primaryAction: { title: "Delete Category", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    try {
      await deleteCategory(environment.supportPath, cat.id, catalog.rev);
      await showToast({ style: Toast.Style.Success, title: "Category Deleted", message: cat.name });
      revalidate();
    } catch (err) {
      await showErrorToast("Could Not Delete Category", (err as Error).message);
    }
  };

  const openCreateForm = () => {
    if (!catalog) return;
    push(<CategoryFormView applications={applications} catalogRev={catalog.rev} onSaved={revalidate} />);
  };

  const openPromptForm = () => {
    if (!catalog) return;
    push(<PromptCategoryForm applications={applications} catalogRev={catalog.rev} onSaved={() => revalidate()} />);
  };

  const appLabel = (bundleId: string) => {
    const app = applications.find((a) => a.bundleId === bundleId);
    return app ? app.name : bundleId + " (not installed)";
  };

  const builtinCategories = catalog?.categories.filter((c) => c.builtin) ?? [];
  const customCategories = catalog?.categories.filter((c) => !c.builtin) ?? [];

  return (
    <List
      isShowingDetail
      isLoading={isLoading}
      searchBarPlaceholder="Search focus categories..."
      actions={
        <ActionPanel>
          <Action title="Create Focus Category" icon={Icon.Plus} onAction={openCreateForm} />
          <Action
            title="Create Category from Prompt"
            icon={Icon.Stars}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            onAction={openPromptForm}
          />
        </ActionPanel>
      }
    >
      <List.Section title="Custom Categories" subtitle={`${customCategories.length}`}>
        {customCategories.map((cat) => (
          <List.Item
            key={cat.id}
            title={cat.name}
            subtitle={`${cat.apps.length} apps · ${cat.sites.length} websites`}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Apps"
                      text={cat.apps.length ? cat.apps.map(appLabel).join(", ") : "None"}
                    />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title="Websites"
                      text={cat.sites.length ? cat.sites.join(", ") : "None"}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            accessories={[{ tag: { value: "Custom", color: Color.Blue } }]}
            actions={
              <ActionPanel>
                <Action
                  title="Edit Category"
                  icon={Icon.Pencil}
                  onAction={() => {
                    if (!catalog) return;
                    push(
                      <CategoryFormView
                        initial={cat}
                        applications={applications}
                        catalogRev={catalog.rev}
                        onSaved={revalidate}
                      />,
                    );
                  }}
                />
                <Action
                  title="Duplicate Category"
                  icon={Icon.Duplicate}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() => handleDuplicate(cat)}
                />
                <Action
                  title="Create Focus Category"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  onAction={openCreateForm}
                />
                <Action
                  title="Create Category from Prompt"
                  icon={Icon.Stars}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                  onAction={openPromptForm}
                />
                <Action
                  title="Delete Category"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => handleDelete(cat)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      <List.Section title="Built-in Categories (Read-Only)" subtitle={`${builtinCategories.length}`}>
        {builtinCategories.map((cat) => (
          <List.Item
            key={cat.id}
            title={cat.name}
            subtitle={`${cat.apps.length} apps · ${cat.sites.length} websites`}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Apps"
                      text={cat.apps.length ? cat.apps.map(appLabel).join(", ") : "None"}
                    />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title="Websites"
                      text={cat.sites.length ? cat.sites.join(", ") : "None"}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            accessories={[{ tag: { value: "Built-in", color: Color.SecondaryText } }]}
            actions={
              <ActionPanel>
                <Action
                  title="Duplicate as Custom Category"
                  icon={Icon.Duplicate}
                  onAction={() => handleDuplicate(cat)}
                />
                <Action
                  title="Create Focus Category"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  onAction={openCreateForm}
                />
                <Action
                  title="Create Category from Prompt"
                  icon={Icon.Stars}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                  onAction={openPromptForm}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
