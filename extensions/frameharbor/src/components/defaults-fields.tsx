import { Form } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import type { Cli } from "../cli/client";
import type { Layout } from "../cli/documents";
import type { DefaultsValues } from "../lib/ingest-form";
import { CUSTOM_LAYOUT } from "../lib/layouts";

type ItemProps<T extends Form.Value> = Partial<Form.ItemProps<T>> & { id: string };

export function DestinationFields(props: { destination: ItemProps<string[]>; backups: ItemProps<string[]> }) {
  return (
    <>
      <Form.FilePicker
        title="Destination"
        canChooseFiles={false}
        canChooseDirectories
        allowMultipleSelection={false}
        {...props.destination}
      />
      <Form.FilePicker
        title="Backup Destination"
        info="Optional. Every file is copied to each destination and verified there."
        canChooseFiles={false}
        canChooseDirectories
        allowMultipleSelection
        {...props.backups}
      />
    </>
  );
}

export function LayoutFields(props: {
  cli: Cli;
  presets: Layout[];
  values: DefaultsValues;
  layout: ItemProps<string>;
  template: ItemProps<string>;
}) {
  const isCustom = props.values.layout === CUSTOM_LAYOUT;
  const template = props.values.template.trim();
  const abortable = useRef<AbortController>(null);
  const { data: check } = usePromise(
    (value: string) => props.cli.checkLayout(value, abortable.current?.signal),
    [template],
    // Submitting checks the template again and reports what went wrong there.
    { execute: isCustom && template !== "", abortable, onError: () => undefined },
  );
  const checked = isCustom && check?.template === template ? check : undefined;
  const example = isCustom ? checked?.example : props.presets.find(({ id }) => id === props.values.layout)?.example;

  return (
    <>
      <Form.Dropdown title="Folder Layout" {...props.layout}>
        {props.presets.map((preset) => (
          <Form.Dropdown.Item key={preset.id} value={preset.id} title={preset.name} />
        ))}
        <Form.Dropdown.Item value={CUSTOM_LAYOUT} title="Custom Template" />
      </Form.Dropdown>
      {isCustom && (
        <Form.TextField
          title="Template"
          placeholder="{year}/{date}/{camera}"
          info="Tokens: {year} {month} {day} {date} {camera} {kind} {card} {name} {path}"
          {...props.template}
          error={
            props.template.error ?? (checked?.valid === false ? (checked.error ?? "Not a valid template") : undefined)
          }
        />
      )}
      {example && <Form.Description title="Example" text={example} />}
    </>
  );
}
