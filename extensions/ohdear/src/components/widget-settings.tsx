import { Action, ActionPanel, Form, Icon, List, LocalStorage, popToRoot, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { directory } from "../api";
import { changes } from "../oauth";
import { canChart, selectSites, settingsFor, settingsKey, WidgetName, widgets } from "../utils/widget-data";

async function choices(name: WidgetName) {
  const { sites: all, connection, team } = await directory();
  const settings = await settingsFor(name, connection);
  const sites = name === "open-issues" ? all : all.filter(canChart);
  return { settings, sites, team, connection };
}

export default function WidgetSettings({ name }: { name: WidgetName }) {
  const { data, error, revalidate } = usePromise(choices, [name]);
  if (error)
    return (
      <List>
        <List.EmptyView
          title="Couldn’t load monitors"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  if (!data) return <List isLoading />;
  return <Filters key={data.connection} name={name} {...data} />;
}

function Filters({
  name,
  sites,
  team,
  connection,
  settings,
}: Awaited<ReturnType<typeof choices>> & { name: WidgetName }) {
  const [draft, setDraft] = useState(settings);
  const issues = name === "open-issues";
  const tags = [...new Set(sites.flatMap((site) => site.tags))].sort();
  const types = new Map(sites.flatMap((site) => site.checks.map((check) => [check.type, check.label] as const)));
  const selected = selectSites(sites, draft);
  const count = !issues && !draft.sites.length && !draft.tags.length ? 0 : selected.length;

  async function save() {
    if (!issues && !count) {
      await showToast(Toast.Style.Failure, "Choose a monitor or tag with uptime monitoring");
      return false;
    }
    if (!issues && draft.sites.length > 12) {
      await showToast(Toast.Style.Failure, "Choose up to 12 monitors");
      return false;
    }
    const key = settingsKey(name, connection);
    await LocalStorage.setItem(key, JSON.stringify(draft));
    changes.set(key, String(Date.now()));
    await popToRoot();
    await showToast(Toast.Style.Success, `${widgets[name]} settings saved`);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Widget Settings" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.Description title="Widget" text={widgets[name]} />
      <Form.Description title="Team" text={team.name} />
      <Form.TagPicker
        id="sites"
        title="Monitors"
        placeholder="Search by name or address"
        value={draft.sites}
        onChange={(sites) => setDraft({ ...draft, sites })}
      >
        {sites.map((site) => (
          <Form.TagPicker.Item
            key={site.id}
            value={String(site.id)}
            title={site.label && site.label !== site.sort_url ? `${site.label} (${site.sort_url})` : site.sort_url}
          />
        ))}
      </Form.TagPicker>
      <Form.TagPicker
        id="tags"
        title="Include Tags"
        placeholder="Also include monitors with any of these tags"
        value={draft.tags}
        onChange={(tags) => setDraft({ ...draft, tags })}
      >
        {tags.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
      <Form.Description
        title={`${count} matching ${count === 1 ? "monitor" : "monitors"}`}
        text={
          issues
            ? "Leave monitors and tags empty to include all monitors on your team."
            : "Choose up to 12 monitors. Tagged monitors fill the remaining slots."
        }
      />
      <Form.Separator />
      {issues ? (
        <>
          <Form.TagPicker
            id="checks"
            title="Checks"
            placeholder="All check types"
            value={draft.checks}
            onChange={(checks) => setDraft({ ...draft, checks })}
          >
            {[...types].map(([type, label]) => (
              <Form.TagPicker.Item key={type} value={type} title={label || type} />
            ))}
          </Form.TagPicker>
          <Form.Checkbox
            id="healthy"
            label="Include healthy monitors"
            info="Show monitors below issues when all enabled checks matching your filter have passed."
            value={draft.healthy ?? false}
            onChange={(healthy) => setDraft({ ...draft, healthy })}
          />
          <Form.Checkbox
            id="warnings"
            label="Include warnings"
            value={draft.warnings}
            onChange={(warnings) => setDraft({ ...draft, warnings })}
          />
          <Form.Checkbox
            id="snoozed"
            label="Include snoozed checks"
            value={draft.snoozed}
            onChange={(snoozed) => setDraft({ ...draft, snoozed })}
          />
        </>
      ) : (
        <>
          <Form.Dropdown
            id="display"
            title="Display"
            value={draft.compact ? "compact" : "charts"}
            onChange={(display) => setDraft({ ...draft, compact: display === "compact" })}
          >
            <Form.Dropdown.Item value="charts" title="Charts" icon={Icon.LineChart} />
            <Form.Dropdown.Item value="compact" title="Compact List" icon={Icon.List} />
          </Form.Dropdown>
          <Form.Description
            text={
              draft.compact
                ? "See uptime and the latest response time for up to 9 monitors at once."
                : "See response time trends for up to 4 monitors at once."
            }
          />
          {!draft.compact && (
            <Form.Dropdown
              id="hours"
              title="Time Range"
              value={draft.hours}
              onChange={(hours) => setDraft({ ...draft, hours })}
            >
              <Form.Dropdown.Item value="1" title="Last Hour" />
              <Form.Dropdown.Item value="6" title="Last 6 Hours" />
              <Form.Dropdown.Item value="24" title="Last 24 Hours" />
            </Form.Dropdown>
          )}
        </>
      )}
    </Form>
  );
}
