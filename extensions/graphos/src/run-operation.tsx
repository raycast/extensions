import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { validateOperation as validateDocument } from "./validate-operation";
import { curlTemplate } from "./curl";
import { publishedSchema } from "./variant";
import { GraphQLError } from "graphql/error";
import { useMemo, useRef, useState } from "react";
import { useHeaderRows, VariantHeadersAction } from "./headers";
import {
  operationNames,
  overrideOrigin,
  sendOperation,
  UnsupportedOperationError,
  type OperationHeader,
} from "./operation";
import {
  fillDocument,
  maskUnquotedPlaceholders,
  mergeHeaders,
  placeholderNames,
  resolvePlaceholders,
} from "./placeholders";
import { clearPlaceholders, loadRunSettings, rememberPlaceholders } from "./variant-settings";
import { queryPlatformApi } from "./platform-api";
import { SaveOperationForm } from "./save-operation-form";
import { ResponseView } from "./response-view";
import { usePlatformList } from "./use-platform-list";

const SAVED_OPERATION = /* GraphQL */ `
  query SavedOperation($collectionId: ID!, $operationId: ID!) {
    me {
      __typename
    }
    operationCollection(id: $collectionId) {
      __typename
      ... on OperationCollection {
        operation(id: $operationId) {
          __typename
          ... on OperationCollectionEntry {
            name
            currentOperationRevision {
              body
              variables
              headers {
                name
                value
              }
            }
          }
          ... on NotFoundError {
            message
          }
        }
      }
      ... on PermissionError {
        message
      }
      ... on NotFoundError {
        message
      }
      ... on ValidationError {
        message
      }
    }
  }
`;

export type RunTarget = { graphRef: string; endpoint: string; explorerUrl: string };

type SavedOperation = {
  __typename: "OperationCollectionEntry";
  name: string;
  currentOperationRevision: {
    body: string;
    variables: string | null;
    headers: OperationHeader[] | null;
  };
};

type SavedOperationData = {
  operationCollection:
    | {
        __typename: "OperationCollection";
        operation: SavedOperation | { __typename: "NotFoundError"; message: string } | null;
      }
    | { __typename: "NotFoundError" | "PermissionError" | "ValidationError"; message: string };
};

async function fetchSavedOperation(collectionId: string, operationId: string): Promise<SavedOperation> {
  const { operationCollection } = await queryPlatformApi<SavedOperationData>(SAVED_OPERATION, {
    collectionId,
    operationId,
  });
  if (operationCollection.__typename !== "OperationCollection") {
    throw new Error(operationCollection.message);
  }
  const { operation } = operationCollection;
  if (!operation) {
    throw new Error("This saved operation is no longer available.");
  }
  if (operation.__typename === "NotFoundError") {
    throw new Error(operation.message);
  }
  return operation;
}

type SavedOperationProps = { target: RunTarget; collectionId: string; operationId: string };

export function SavedOperationForm({ target, collectionId, operationId }: SavedOperationProps) {
  const { data, errorView } = usePlatformList(
    fetchSavedOperation,
    [collectionId, operationId],
    "Couldn't load saved operation",
  );
  if (errorView) {
    return errorView;
  }
  if (!data) {
    return <Form isLoading />;
  }
  return <RunOperationForm target={target} savedOperation={data} />;
}

type RunFormProps = {
  target: RunTarget;
  savedOperation?: SavedOperation;
  starter?: { query: string; variables: string; templates?: ReadonlyMap<string, string> };
};

export function RunOperationForm(props: RunFormProps) {
  const { data, errorView } = usePlatformList(
    loadRunSettings,
    [props.target.graphRef],
    "Couldn't load variant settings",
  );
  if (errorView) {
    return errorView;
  }
  return data ? <RunForm {...props} settings={data} /> : <Form isLoading />;
}

type RunFormValues = { endpoint: string };

function RunForm({
  target,
  savedOperation,
  starter,
  settings,
}: RunFormProps & { settings: Awaited<ReturnType<typeof loadRunSettings>> }) {
  const revision = savedOperation?.currentOperationRevision;
  const [query, setQuery] = useState(revision?.body ?? starter?.query ?? "");
  const [drafts, setDrafts] = useState(() => new Map<string, string>());
  const [selection, setSelection] = useState("");
  const [endpoint, setEndpoint] = useState(target.endpoint);
  const [approvedEndpoint, setApprovedEndpoint] = useState<string>();
  const [variantHeaders, setVariantHeaders] = useState(settings.headers);
  const [values, setValues] = useState(settings.placeholders);
  const rows = useHeaderRows(revision?.headers ?? []);
  const destination = overrideOrigin(endpoint, target.endpoint);

  function headersFor(address: string) {
    const includeVariantHeaders = !overrideOrigin(address, target.endpoint) || approvedEndpoint === address;
    return mergeHeaders(includeVariantHeaders ? variantHeaders : [], rows.headers);
  }

  const names = useMemo(() => {
    try {
      return operationNames(fillDocument(query, values));
    } catch {
      return operationNames(maskUnquotedPlaceholders(query));
    }
  }, [query, values]);
  const operationName = names.length > 1 && names.includes(selection) ? selection : "";
  const draftKey = names.length === 1 && starter?.templates ? names[0] : operationName;
  const variables =
    drafts.get(draftKey) ?? starter?.templates?.get(draftKey) ?? revision?.variables ?? starter?.variables ?? "";
  const placeholders = placeholderNames({ query, variables, headers: headersFor(endpoint) });
  const busy = useRef(false);
  const { push } = useNavigation();

  async function validateOperation() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Loading published schema…" });
    try {
      const schema = await publishedSchema(target.graphRef);
      if (!schema) throw new Error("No published schema for this variant.");
      const errors = validateDocument(schema.document, fillDocument(query, values), {
        operationName,
        variables: fillDocument(variables, values),
      });
      if (errors.length) throw errors[0];
      toast.style = Toast.Style.Success;
      toast.title = "Operation and variables match the published schema";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't validate operation";
      if (error instanceof GraphQLError && placeholders.length) {
        const location = error.locations?.[0];
        toast.message = location
          ? `Check line ${location.line}, column ${location.column}.`
          : "Check the document and placeholder values.";
      } else toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  async function forgetValues() {
    if (busy.current) {
      await showToast({ style: Toast.Style.Failure, title: "Wait for the operation to finish before clearing values" });
      return;
    }
    busy.current = true;
    try {
      if (
        !(await confirmAlert({
          title: "Clear Placeholder Values?",
          message: `Remove remembered values for ${target.graphRef}? Variant headers will stay in place.`,
          primaryAction: { title: "Clear Values", style: Alert.ActionStyle.Destructive },
        }))
      )
        return;
      await clearPlaceholders(target.graphRef);
      setValues({});
      await showToast({ style: Toast.Style.Success, title: "Cleared placeholder values" });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't clear placeholder values" });
    } finally {
      busy.current = false;
    }
  }

  async function copyTemplate(text: string, title: string) {
    try {
      await Clipboard.copy(text, { concealed: true });
      await showToast({ style: Toast.Style.Success, title });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't copy to clipboard" });
    }
  }

  async function copyCurl({ endpoint }: RunFormValues) {
    try {
      const command = curlTemplate({ endpoint, operationName, query, variables, headers: headersFor(endpoint) });
      if (
        !(await confirmAlert({
          title: "Copy cURL Template?",
          message:
            "This includes the endpoint path and literal values in the operation and variables. Check for secrets before sharing. Literal header values and URL parameters are removed. Placeholders stay unresolved.",
          primaryAction: { title: "Copy Template" },
        }))
      )
        return;
      await copyTemplate(command, "Copied cURL template");
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't copy cURL template" });
    }
  }

  async function run({ endpoint }: RunFormValues) {
    if (busy.current) {
      return;
    }
    busy.current = true;
    const template = { endpoint, operationName, query, variables, headers: headersFor(endpoint) };
    const placeholders = placeholderNames(template);
    setApprovedEndpoint(undefined);
    const toast = new Toast({ style: Toast.Style.Animated, title: "Running operation…" });
    try {
      await toast.show();
      const request = resolvePlaceholders(template, values);
      const response = await sendOperation(request);
      await toast.hide();
      push(<ResponseView response={response} />);
      if (placeholders.length) {
        const used = Object.fromEntries(placeholders.map((name) => [name, values[name]]));
        await rememberPlaceholders(target.graphRef, used).catch((error) =>
          showFailureToast(error, { title: "Couldn't remember placeholder values" }),
        );
      }
    } catch (error) {
      toast.style = Toast.Style.Failure;
      if (error instanceof UnsupportedOperationError) {
        toast.title = error.message;
        toast.primaryAction = { title: "Open in Studio", onAction: () => open(target.explorerUrl) };
      } else {
        toast.title = "Couldn't run operation";
        if (error instanceof GraphQLError && placeholders.length) {
          toast.message = "Check the GraphQL syntax and placeholder values.";
        } else {
          toast.message = error instanceof Error ? error.message : String(error);
        }
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <Form
      navigationTitle={savedOperation?.name ?? "New Operation"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Operation" icon={Icon.Play} onSubmit={run} />
          <Action.SubmitForm
            title="Validate Against Published Schema"
            icon={Icon.CheckCircle}
            onSubmit={validateOperation}
          />
          <Action.Push
            title="Save as New Operation"
            icon={Icon.SaveDocument}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <SaveOperationForm
                graphRef={target.graphRef}
                query={query}
                variables={variables}
                operationName={operationName}
              />
            }
          />
          <Action.SubmitForm title="Copy as Curl" icon={Icon.Terminal} onSubmit={copyCurl} />
          <Action
            title="Copy Operation"
            icon={Icon.Clipboard}
            onAction={() => copyTemplate(query, "Copied operation")}
          />
          {variables.trim() !== "" && (
            <Action
              title="Copy Variables"
              icon={Icon.Clipboard}
              onAction={() => copyTemplate(variables, "Copied variables")}
            />
          )}
          {rows.actions}
          <VariantHeadersAction graphRef={target.graphRef} onSave={setVariantHeaders} />
          <Action.OpenInBrowser title="Open in Studio" url={target.explorerUrl} />
          {Object.keys(values).length > 0 && (
            <Action
              title="Clear Placeholder Values"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={forgetValues}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="endpoint"
        title="Endpoint"
        value={endpoint}
        onChange={(value) => {
          setEndpoint(value);
          setApprovedEndpoint(undefined);
        }}
        placeholder="https://example.com/graphql"
      />
      {destination && (
        <>
          <Form.Description
            title="Request Destination"
            text={`${destination} receives the operation, variables, and headers from this form.`}
          />
          {variantHeaders.length > 0 && (
            <Form.Checkbox
              id="includeVariantHeaders"
              label="Send variant headers to this destination for this run"
              value={approvedEndpoint === endpoint}
              onChange={(include) => setApprovedEndpoint(include ? endpoint : undefined)}
              storeValue={false}
            />
          )}
        </>
      )}
      <Form.TextArea
        id="query"
        title="Operation"
        placeholder="query RootType { __typename }"
        value={query}
        onChange={setQuery}
        autoFocus
      />
      {names.length > 1 && (
        <Form.Dropdown
          id="operationName"
          title="Operation Name"
          value={operationName}
          onChange={setSelection}
          storeValue={false}
        >
          <Form.Dropdown.Item value="" title="Choose an operation…" />
          {names.map((name) => (
            <Form.Dropdown.Item key={name} value={name} title={name} />
          ))}
        </Form.Dropdown>
      )}
      {starter && !drafts.has(draftKey) && variables && (
        <Form.Description text="Replace null with a value for each variable required by the selected operation." />
      )}
      <Form.TextArea
        id="variables"
        title="Variables"
        placeholder="{}"
        value={variables}
        onChange={(text) => setDrafts((current) => new Map(current).set(draftKey, text))}
      />
      {placeholders.length > 0 && (
        <>
          <Form.Separator />
          <Form.Description
            title="Placeholders"
            text={`Values are remembered on this device for ${target.graphRef}.`}
          />
          {placeholders.map((name) => (
            <Form.PasswordField
              key={name}
              id={`placeholder-${name}`}
              title={name}
              placeholder={`Value for {{${name}}}`}
              value={Object.hasOwn(values, name) ? values[name] : ""}
              onChange={(value) => setValues((current) => ({ ...current, [name]: value }))}
            />
          ))}
        </>
      )}
      <Form.Separator />
      {variantHeaders.length > 0 && (!destination || approvedEndpoint === endpoint) && (
        <Form.Description title="Variant headers" text={variantHeaders.map(({ name }) => name).join(", ")} />
      )}
      <Form.Description title="Headers" text="These are sent to the endpoint and override any variant headers." />
      {rows.fields}
    </Form>
  );
}
