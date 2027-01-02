import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  LaunchType,
  List,
  launchCommand,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedState, useForm } from "@raycast/utils";
import { useState } from "react";
import { EmptyState, RetryAction } from "./components/EmptyState";
import { errorText, motif, useMotif } from "./lib/cli";
import { catalogLicence, licenceStanding } from "./lib/licence";
import { dyeFor } from "./lib/pattern";
import { plain } from "./lib/prompt";
import { LICENCE_COLORS } from "./lib/tile";
import { withToast } from "./lib/toast";
import type { AddResult, CatalogEntry, DirectoryLibrary } from "./lib/types";

/** Cloning and indexing a large library, then building its search vectors, can take minutes. */
const ADD_TIMEOUT = 15 * 60_000;

const DOWNLOAD_NOTE =
  "motif downloads the files and reads them. It never runs the library's scripts or installs its packages.";

export default function AddLibrary() {
  const { data, isLoading, error, revalidate } = useMotif<CatalogEntry[]>(["catalog"]);
  const directory = useMotif<DirectoryLibrary[]>(["catalog", "--directory"]);
  // A library can be in both lists, and an added one changes in both.
  const refresh = () => {
    revalidate();
    directory.revalidate();
  };
  const [showingDetail, setShowingDetail] = useCachedState("catalog-detail", true);
  const entries = error ? [] : (data ?? []);
  const available = entries.filter((entry) => !entry.installed);
  const added = entries.filter((entry) => entry.installed);

  // Every row ends with the same two actions.
  const commonActions = (
    <ActionPanel.Section>
      <Action.Push
        title="Add from URL or Path"
        icon={Icon.Link}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<AddFromUrl onAdded={refresh} />}
      />
      <Action
        title={showingDetail ? "Hide Details" : "Show Details"}
        icon={Icon.Sidebar}
        shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
        onAction={() => setShowingDetail(!showingDetail)}
      />
    </ActionPanel.Section>
  );
  const row = (entry: CatalogEntry) => (
    <LibraryRow key={entry.id} entry={entry} compact={showingDetail} onChange={refresh} commonActions={commonActions} />
  );

  return (
    <List
      isLoading={isLoading || directory.isLoading}
      isShowingDetail={showingDetail && entries.length > 0}
      searchBarPlaceholder="Filter by name, framework or license"
    >
      {!isLoading && entries.length === 0 && (
        <EmptyState
          as={List.EmptyView}
          error={error}
          onRetry={refresh}
          icon={Icon.Box}
          title="The Catalog Is Empty"
          description="You can still add any repository, registry or folder."
        >
          <Action.Push title="Add from URL or Path" icon={Icon.Link} target={<AddFromUrl onAdded={refresh} />} />
        </EmptyState>
      )}
      <List.Section title="Not Added" subtitle={String(available.length)}>
        {available.map(row)}
      </List.Section>
      <List.Section title="Added" subtitle={String(added.length)}>
        {added.map(row)}
      </List.Section>
      <List.Section title="shadcn Registry Directory" subtitle={directory.data && String(directory.data.length)}>
        {(directory.error ? [] : (directory.data ?? [])).map((library) => (
          <DirectoryRow
            key={library.name}
            library={library}
            compact={showingDetail}
            onChange={refresh}
            commonActions={commonActions}
          />
        ))}
        {directory.error && entries.length > 0 && (
          <List.Item
            title="Could Not Load the Directory"
            subtitle={showingDetail ? undefined : errorText(directory.error)}
            icon={Icon.Warning}
            detail={<List.Item.Detail markdown={errorText(directory.error)} />}
            actions={
              <ActionPanel>
                <RetryAction onRetry={directory.revalidate} />
                {commonActions}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
      {entries.length > 0 && (
        <List.Section title="Other">
          <List.Item
            title="Add from URL or Path…"
            subtitle={showingDetail ? undefined : "Any git repository, shadcn registry or local folder"}
            icon={Icon.Link}
            detail={
              <List.Item.Detail
                markdown={`## Add from URL or Path\n\nAny git repository (\`owner/repo\` or a URL), a shadcn \`registry.json\` URL, or a local folder.\n\n${DOWNLOAD_NOTE}`}
              />
            }
            actions={<ActionPanel>{commonActions}</ActionPanel>}
          />
        </List.Section>
      )}
    </List>
  );
}

function LibraryRow({
  entry,
  compact,
  onChange,
  commonActions,
}: {
  entry: CatalogEntry;
  /** The details sidebar is open, so the row keeps to the name. */
  compact: boolean;
  onChange: () => void;
  commonActions: React.ReactNode;
}) {
  const { installed } = entry;
  const dye = dyeFor(installed?.sourceId ?? entry.id, entry.dye);
  return (
    <List.Item
      title={entry.name}
      subtitle={compact ? undefined : entry.description}
      icon={{ source: Icon.Box, tintColor: { light: dye.light, dark: dye.dark } }}
      keywords={[entry.id, ...entry.frameworks, entry.license]}
      accessories={compact ? installedAccessory(entry) : [...installedAccessory(entry), ...factAccessories(entry)]}
      detail={<LibraryDetail entry={entry} />}
      actions={
        <ActionPanel title={entry.name}>
          <ActionPanel.Section>
            {installed ? (
              <>
                <Action
                  title="Browse Components"
                  icon={Icon.AppWindowGrid3x3}
                  onAction={async () => {
                    try {
                      await launchCommand({
                        name: "search-components",
                        type: LaunchType.UserInitiated,
                        context: { library: installed.sourceId },
                      });
                    } catch (err) {
                      await showFailureToast(err, { title: "Could not open Search Components" });
                    }
                  }}
                />
                <Action
                  title="Update Library"
                  icon={Icon.ArrowClockwise}
                  shortcut={{ modifiers: ["cmd"], key: "u" }}
                  onAction={() => updateLibrary(entry.name, installed.sourceId, onChange)}
                />
              </>
            ) : (
              <Action
                title="Add Library"
                icon={Icon.Plus}
                onAction={() => addLibrary(entry.repository, entry.name, onChange)}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Links">
            <Action.OpenInBrowser
              title="Open Website"
              url={entry.website}
              shortcut={Keyboard.Shortcut.Common.OpenWith}
            />
            <Action.OpenInBrowser
              title="Open Repository"
              icon={Icon.CodeBlock}
              url={entry.repository}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <Action.CopyToClipboard
              title="Copy Add Command"
              content={`motif add ${entry.repository}`}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
          {commonActions}
        </ActionPanel>
      }
    />
  );
}

function DirectoryRow({
  library,
  compact,
  onChange,
  commonActions,
}: {
  library: DirectoryLibrary;
  compact: boolean;
  onChange: () => void;
  commonActions: React.ReactNode;
}) {
  const { name, description, website, components, installed } = library;
  const items = components === null ? undefined : `${components.toLocaleString("en")} items`;
  return (
    <List.Item
      title={name}
      subtitle={compact ? undefined : description}
      icon={Icon.Globe}
      keywords={[name.slice(1), ...description.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2)]}
      accessories={
        installed
          ? [{ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Added" }]
          : compact
            ? []
            : [{ text: items }]
      }
      detail={
        <List.Item.Detail markdown={[`## ${plain(name)}`, plain(description), items].filter(Boolean).join("\n\n")} />
      }
      actions={
        <ActionPanel title={name}>
          {!installed && (
            <Action title="Add Library" icon={Icon.Plus} onAction={() => addLibrary(name, name, onChange)} />
          )}
          {website && <Action.OpenInBrowser title="Open Website" url={website} />}
          {commonActions}
        </ActionPanel>
      }
    />
  );
}

const licenceColor = (license: string) => LICENCE_COLORS[licenceStanding(catalogLicence(license))];

const componentCount = (count: number) => `${count.toLocaleString("en")} components`;

function installedAccessory({ installed }: CatalogEntry): List.Item.Accessory[] {
  if (!installed) return [];
  const icon = { source: Icon.CheckCircle, tintColor: Color.Green };
  return [{ icon, tooltip: `Added, ${componentCount(installed.components)}` }];
}

function factAccessories({ license, note, stars }: CatalogEntry): List.Item.Accessory[] {
  const compactStars = stars.toLocaleString("en", { notation: "compact", maximumFractionDigits: 1 });
  return [
    { tag: { value: license, color: licenceColor(license) }, tooltip: note ?? "License" },
    { icon: Icon.Star, text: compactStars, tooltip: `${stars.toLocaleString("en")} GitHub stars` },
  ];
}

const { Label, Link, Separator, TagList } = List.Item.Detail.Metadata;

function LibraryDetail({ entry }: { entry: CatalogEntry }) {
  const { installed } = entry;
  return (
    <List.Item.Detail
      markdown={[`## ${entry.name}`, entry.description, entry.note && `> ${entry.note}`].filter(Boolean).join("\n\n")}
      metadata={
        <List.Item.Detail.Metadata>
          <TagList title="Status">
            <TagList.Item
              text={installed ? `Added, ${componentCount(installed.components)}` : "Not Added"}
              color={installed ? Color.Green : Color.SecondaryText}
            />
          </TagList>
          <TagList title="License">
            <TagList.Item text={entry.license} color={licenceColor(entry.license)} />
          </TagList>
          <TagList title="Frameworks">
            {entry.frameworks.map((framework) => (
              <TagList.Item key={framework} text={framework} />
            ))}
          </TagList>
          <Label title="GitHub Stars" text={entry.stars.toLocaleString("en")} icon={Icon.Star} />
          <Separator />
          <Link title="Website" target={entry.website} text={entry.website.replace(/^https?:\/\/(www\.)?/, "")} />
          <Link
            title="Repository"
            target={entry.repository}
            text={entry.repository.replace("https://github.com/", "")}
          />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function AddFromUrl({ onAdded }: { onAdded: () => void }) {
  const { pop } = useNavigation();
  const [submitting, setSubmitting] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ source: string }>({
    onSubmit: async ({ source }) => {
      if (submitting) return;
      setSubmitting(true);
      const input = source.trim();
      const ok = await addLibrary(input, input, onAdded);
      setSubmitting(false);
      if (ok) pop();
    },
    validation: { source: (value) => (value?.trim() ? undefined : "Enter a repository, URL or folder") },
  });
  return (
    <Form
      isLoading={submitting}
      navigationTitle="Add Library from URL or Path"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Library" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.source}
        title="Source"
        placeholder="owner/repo, a git URL, a registry.json URL or a local folder"
        autoFocus
      />
      <Form.Description text={DOWNLOAD_NOTE} />
    </Form>
  );
}

function addLibrary(input: string, name: string, onAdded: () => void) {
  return withToast(`Adding ${name}`, `Could not add ${name}`, async () => {
    const { source, index, warnings } = await motif<AddResult>(["add", "--", input], { timeout: ADD_TIMEOUT });
    onAdded();
    return {
      title: `Added ${source.name}: ${componentCount(index?.total ?? source.componentCount)}`,
      message: warnings[0],
    };
  });
}

function updateLibrary(name: string, sourceId: string, onUpdated: () => void) {
  return withToast(`Updating ${name}`, `Could not update ${name}`, async () => {
    await motif(["update", sourceId], { timeout: ADD_TIMEOUT });
    onUpdated();
    return { title: `Updated ${name}` };
  });
}
