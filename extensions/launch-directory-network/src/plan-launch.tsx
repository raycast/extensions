import { Action, ActionPanel, Form, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { listSites, normalizeProductUrl, Plan, planLaunch } from "./api";

// Plans a launch: one pre-filled submit page per chosen site. Nothing is submitted or paid here;
// the maker signs in and submits on each site itself.
export default function Command() {
  const { push } = useNavigation();
  const { data: sites, isLoading } = useCachedPromise(listSites, []);
  const [urlError, setUrlError] = useState<string | undefined>();
  const [planning, setPlanning] = useState(false);
  // A ref, not only state: two quick submits in one render both see the flag.
  const busy = useRef(false);

  async function onSubmit(values: { url: string; sites: string[] }) {
    const url = normalizeProductUrl(values.url);
    if (!url) {
      setUrlError("Enter your product's website, e.g. https://example.com");
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setPlanning(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Planning your launch" });
    try {
      const plan = await planLaunch(url, values.sites);
      toast.hide();
      push(<PlanList plan={plan} />);
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not plan the launch";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      busy.current = false;
      setPlanning(false);
    }
  }

  return (
    <Form
      isLoading={isLoading || planning}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Plan Launch" icon={Icon.Rocket} onSubmit={onSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Get a submit page for each site, already filled with your product's website. You sign in and submit on each site yourself; nothing is submitted or paid from Raycast." />
      <Form.TextField
        id="url"
        title="Product Website"
        placeholder="https://example.com"
        error={urlError}
        onChange={() => setUrlError(undefined)}
      />
      <Form.TagPicker id="sites" title="Sites" placeholder="Leave empty for every site">
        {(sites ?? []).map((s) => (
          <Form.TagPicker.Item key={s.key} value={s.key} title={s.name} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

function PlanList({ plan }: { plan: Plan }) {
  return (
    <List navigationTitle="Launch Plan" searchBarPlaceholder="Filter sites">
      <List.Section title={`Submit ${plan.url}`} subtitle={`${plan.sites.length} sites`}>
        {plan.sites.map((s) => (
          <List.Item
            key={s.site}
            title={s.name}
            icon={Icon.Upload}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Submit Page" icon={Icon.Upload} url={s.submit_page} />
                {s.pricing ? (
                  <Action.OpenInBrowser title="See Launch Options" icon={Icon.List} url={s.pricing} />
                ) : null}
                <Action.CopyToClipboard title="Copy Submit Page URL" icon={Icon.Clipboard} content={s.submit_page} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
