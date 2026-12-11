import { Action, ActionPanel, Form, popToRoot } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { connectionId, listAuthFiles, type ConnectionId } from "../api";
import { providerIcon } from "../providerIcon";
import { providerTitle } from "../providers";
import { readHiddenProviders, writeHiddenProviders } from "./providerSelection";

export function WidgetProviderPicker() {
  const { data, error, isLoading, revalidate } = usePromise(loadProviderChoices, [connectionId()]);

  return (
    <Form
      navigationTitle="Choose Widget Providers"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {data && data.providers.length > 0 ? (
            <Action.SubmitForm
              title="Save Providers"
              onSubmit={async ({ providers }: { providers: string[] }) => {
                const hidden = new Set(await readHiddenProviders());
                const visible = new Set(providers);
                for (const provider of data.providers) {
                  if (visible.has(provider)) hidden.delete(provider);
                  else hidden.add(provider);
                }
                await writeHiddenProviders([...hidden]);
                await popToRoot({ clearSearchBar: true });
              }}
            />
          ) : (
            <Action title="Reload Providers" onAction={revalidate} />
          )}
        </ActionPanel>
      }
    >
      {data && data.providers.length > 0 ? (
        <Form.TagPicker
          id="providers"
          title="Providers"
          placeholder="Select providers to show"
          defaultValue={data.visible}
        >
          {data.providers.map((provider) => (
            <Form.TagPicker.Item
              key={provider}
              value={provider}
              title={providerTitle(provider)}
              icon={providerIcon(provider)}
            />
          ))}
        </Form.TagPicker>
      ) : !isLoading ? (
        <Form.Description text={error ? "Couldn't load providers." : "Connect an account in CLIProxyAPI first."} />
      ) : null}
    </Form>
  );
}

async function loadProviderChoices(connection: ConnectionId) {
  const [accounts, hidden] = await Promise.all([listAuthFiles(connection), readHiddenProviders()]);
  const providers = [...new Set(accounts.map((account) => account.provider || "other"))].sort((a, b) =>
    providerTitle(a).localeCompare(providerTitle(b)),
  );
  return { providers, visible: providers.filter((provider) => !hidden.includes(provider)) };
}
