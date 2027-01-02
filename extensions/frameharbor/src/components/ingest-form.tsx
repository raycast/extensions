import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { basename } from "node:path";
import type { Cli } from "../cli/client";
import type { Config, Layout, Source } from "../cli/documents";
import { showError, showIngestStarted, withToast } from "../lib/feedback";
import { oneLine, placeName } from "../lib/format";
import { defaultsToValues, valuesToDefaults, valuesToOptions } from "../lib/ingest-form";
import type { IngestValues } from "../lib/ingest-form";
import type { TrackedJob } from "../lib/rows";
import { templateProblem, useFormData } from "../lib/use-form-data";
import { DestinationFields, LayoutFields } from "./defaults-fields";
import { ErrorView } from "./error-view";

interface Props {
  cli: Cli;
  /** Without a source the form asks for a folder. */
  source?: Source;
  onStarted: (job: TrackedJob) => void;
}

export function IngestForm(props: Props) {
  const { data, error, revalidate } = useFormData(props.cli);
  if (error) return <ErrorView error={error} onRetry={revalidate} />;
  if (!data) return <Form isLoading />;
  return <LoadedForm {...props} {...data} />;
}

function LoadedForm({ cli, source, onStarted, config, presets }: Props & { config: Config; presets: Layout[] }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, values, setValidationError } = useForm<IngestValues>({
    initialValues: {
      ...defaultsToValues(config, presets),
      source: source ? [source.path] : [],
      name: "",
      remember: config.destinations.length === 0,
    },
    validation: {
      source: (paths) => (paths?.length ? undefined : "Choose a folder"),
      destination: (paths) => (paths?.length ? undefined : "Choose a destination"),
    },
    onSubmit: submit,
  });

  // Raycast submits only the fields on screen. A card has no folder field and a folder has no eject checkbox.
  const submitAll = (visible: Partial<IngestValues>) => handleSubmit({ ...values, ...visible });

  async function submit(submitted: IngestValues): Promise<boolean> {
    const [path] = submitted.source;
    if (!path) return false;
    const jobId = await withToast(`Starting ingest of ${placeName(path)}`, async () => {
      const problem = await templateProblem(cli, submitted);
      if (problem) {
        setValidationError("template", problem);
        return null;
      }
      const options = valuesToOptions(submitted);
      return cli.startIngest(path, { ...options, eject: options.eject && source?.is_volume === true });
    });
    if (!jobId) return false;

    // The ingest is already running, so a failed save must not keep the form open.
    let saveError: unknown = null;
    if (submitted.remember) {
      await cli.saveConfig(valuesToDefaults(submitted)).catch((error: unknown) => (saveError = error));
    }
    pop();
    await (saveError ? showError(saveError) : showIngestStarted());
    onStarted({ jobId, sourceName: source?.name ?? basename(path) });
    return true;
  }

  return (
    <Form
      navigationTitle={source ? `Ingest ${oneLine(source.name)}` : "Ingest Folder"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Ingest" icon={Icon.Download} onSubmit={submitAll} />
        </ActionPanel>
      }
    >
      {source ? (
        <Form.Description title="Source" text={oneLine(source.name)} />
      ) : (
        <Form.FilePicker
          title="Folder to Ingest"
          canChooseFiles={false}
          canChooseDirectories
          allowMultipleSelection={false}
          {...itemProps.source}
        />
      )}
      <DestinationFields destination={itemProps.destination} backups={itemProps.backups} />
      <LayoutFields
        cli={cli}
        presets={presets}
        values={values}
        layout={itemProps.layout}
        template={itemProps.template}
      />
      <Form.TextField
        title="Shoot Name"
        placeholder="Lisbon"
        info="Used by layouts that contain {name}. Leave it empty to skip that folder."
        {...itemProps.name}
      />
      <Form.Separator />
      {source?.is_volume && <Form.Checkbox label="Eject the card when every file is verified" {...itemProps.eject} />}
      <Form.Checkbox label="Remember as defaults" {...itemProps.remember} />
    </Form>
  );
}
