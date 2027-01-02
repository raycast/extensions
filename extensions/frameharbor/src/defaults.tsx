import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import type { Cli } from "./cli/client";
import type { Config, Layout } from "./cli/documents";
import { DestinationFields, LayoutFields } from "./components/defaults-fields";
import { ErrorView } from "./components/error-view";
import { WithCli } from "./components/with-cli";
import { withToast } from "./lib/feedback";
import { defaultsToValues, valuesToDefaults } from "./lib/ingest-form";
import type { DefaultsValues } from "./lib/ingest-form";
import { templateProblem, useFormData } from "./lib/use-form-data";

export default function Command() {
  return <WithCli>{(cli) => <Defaults cli={cli} />}</WithCli>;
}

function Defaults({ cli }: { cli: Cli }) {
  const { data, error, revalidate } = useFormData(cli);
  if (error) return <ErrorView error={error} onRetry={revalidate} />;
  if (!data) return <Form isLoading />;
  return <DefaultsForm cli={cli} {...data} />;
}

function DefaultsForm({ cli, config, presets }: { cli: Cli; config: Config; presets: Layout[] }) {
  const { handleSubmit, itemProps, values, setValidationError } = useForm<DefaultsValues>({
    initialValues: defaultsToValues(config, presets),
    onSubmit: submit,
  });

  async function submit(submitted: DefaultsValues): Promise<boolean> {
    const saved = await withToast("Saving defaults", async () => {
      const problem = await templateProblem(cli, submitted);
      if (problem) {
        setValidationError("template", problem);
        return false;
      }
      await cli.saveConfig(valuesToDefaults(submitted));
      return true;
    });
    if (!saved) return false;
    await showToast({ style: Toast.Style.Success, title: "Defaults saved" });
    return true;
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Defaults" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Every ingest starts with these settings, here and in the FrameHarbor app." />
      <DestinationFields destination={itemProps.destination} backups={itemProps.backups} />
      <LayoutFields
        cli={cli}
        presets={presets}
        values={values}
        layout={itemProps.layout}
        template={itemProps.template}
      />
      <Form.Separator />
      <Form.Checkbox label="Eject the card when every file is verified" {...itemProps.eject} />
    </Form>
  );
}
