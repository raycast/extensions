import { Action, ActionPanel, Form, Icon, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { Fragment, useState } from "react";
import type { OperationHeader } from "./operation";
import { validateVariantHeaders } from "./placeholders";
import { usePlatformList } from "./use-platform-list";
import { loadVariantHeaders, saveVariantHeaders } from "./variant-settings";

const emptyHeader = { name: "", value: "" };

export function useHeaderRows(initial: OperationHeader[], concealed = false) {
  const [headers, setHeaders] = useState(initial.length ? initial : [emptyHeader]);
  const [activeRow, setActiveRow] = useState<number>();
  const ValueField = concealed ? Form.PasswordField : Form.TextField;

  function update(index: number, change: Partial<OperationHeader>) {
    setHeaders((rows) => rows.map((row, i) => (index === i ? { ...row, ...change } : row)));
  }

  const fields = headers.map((header, index) => (
    <Fragment key={index}>
      <Form.TextField
        id={`headerName-${index}`}
        title={`Header ${index + 1}`}
        placeholder="Name"
        value={header.name}
        onChange={(name) => update(index, { name })}
        onFocus={() => setActiveRow(index)}
      />
      <ValueField
        id={`headerValue-${index}`}
        title="Value"
        placeholder="Value"
        value={header.value}
        onChange={(value) => update(index, { value })}
        onFocus={() => setActiveRow(index)}
      />
    </Fragment>
  ));

  const actions = (
    <>
      <Action
        title="Add Header"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() => setHeaders((rows) => [...rows, emptyHeader])}
      />
      {activeRow !== undefined && (
        <Action
          title={`Remove Header ${activeRow + 1}`}
          icon={Icon.Minus}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => {
            setHeaders((rows) => (rows.length === 1 ? [emptyHeader] : rows.filter((_, index) => index !== activeRow)));
            setActiveRow(Math.min(activeRow, Math.max(0, headers.length - 2)));
          }}
        />
      )}
    </>
  );
  return { headers, fields, actions };
}

type VariantHeadersProps = { graphRef: string; onSave?: (headers: OperationHeader[]) => void };

export function VariantHeadersAction(props: VariantHeadersProps) {
  return <Action.Push title="Manage Variant Headers" icon={Icon.Gear} target={<VariantHeaders {...props} />} />;
}

export function VariantHeaders(props: VariantHeadersProps) {
  const { data, errorView } = usePlatformList(loadVariantHeaders, [props.graphRef], "Couldn't load variant headers");
  if (errorView) {
    return errorView;
  }
  return data ? <VariantHeadersForm {...props} initial={data} /> : <Form isLoading />;
}

function VariantHeadersForm({ graphRef, onSave, initial }: VariantHeadersProps & { initial: OperationHeader[] }) {
  const { pop } = useNavigation();
  const { headers, fields, actions } = useHeaderRows(initial, true);

  async function save() {
    try {
      const rows = validateVariantHeaders(headers);
      await saveVariantHeaders(graphRef, rows);
      onSave?.(rows);
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't save variant headers" });
    }
  }

  return (
    <Form
      navigationTitle="Variant Headers"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Variant Headers" icon={Icon.Checkmark} onSubmit={save} />
          {actions}
        </ActionPanel>
      }
    >
      <Form.Description
        title={graphRef}
        text="Sent to the variant's endpoint by default. Headers in the run form take precedence."
      />
      {fields}
    </Form>
  );
}
