import { Action, ActionPanel, Form, Icon, open, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { GraphQLError } from "graphql/error";
import { useMemo, useRef, useState } from "react";
import { useHeaderRows, VariantHeadersAction } from "./headers";
import { operationNames, sendOperation, UnsupportedOperationError, type OperationHeader } from "./operation";
import { fillDocument, mergeHeaders, placeholderNames, resolvePlaceholders } from "./placeholders";
import { loadRunSettings, rememberPlaceholders } from "./variant-settings";
import { queryPlatformApi } from "./platform-api";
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

type RunFormProps = { target: RunTarget; savedOperation?: SavedOperation };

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

type RunFormValues = { endpoint: string; operationName?: string };

function RunForm({
  target,
  savedOperation,
  settings,
}: RunFormProps & { settings: Awaited<ReturnType<typeof loadRunSettings>> }) {
  const revision = savedOperation?.currentOperationRevision;
  const [query, setQuery] = useState(revision?.body ?? "");
  const [variables, setVariables] = useState(revision?.variables ?? "");
  const [variantHeaders, setVariantHeaders] = useState(settings.headers);
  const [values, setValues] = useState(settings.placeholders);
  const rows = useHeaderRows(revision?.headers ?? []);
  const headers = mergeHeaders(variantHeaders, rows.headers);
  const placeholders = placeholderNames({ query, variables, headers });
  const names = useMemo(() => {
    try {
      return operationNames(fillDocument(query, values));
    } catch {
      return [];
    }
  }, [query, values]);
  const sending = useRef(false);
  const { push } = useNavigation();

  async function run({ endpoint, operationName }: RunFormValues) {
    if (sending.current) {
      return;
    }
    sending.current = true;
    const toast = new Toast({ style: Toast.Style.Animated, title: "Running operation…" });
    try {
      await toast.show();
      const request = resolvePlaceholders({ endpoint, operationName, query, variables, headers }, values);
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
      sending.current = false;
    }
  }

  return (
    <Form
      navigationTitle={savedOperation?.name ?? "New Operation"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Operation" icon={Icon.Play} onSubmit={run} />
          {rows.actions}
          <VariantHeadersAction graphRef={target.graphRef} onSave={setVariantHeaders} />
          <Action.OpenInBrowser title="Open in Studio" url={target.explorerUrl} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="endpoint"
        title="Endpoint"
        defaultValue={target.endpoint}
        placeholder="https://example.com/graphql"
      />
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
          key={names.join(",")}
          defaultValue=""
          storeValue={false}
        >
          <Form.Dropdown.Item value="" title="Choose an operation…" />
          {names.map((name) => (
            <Form.Dropdown.Item key={name} value={name} title={name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextArea id="variables" title="Variables" placeholder="{}" value={variables} onChange={setVariables} />
      {placeholders.length > 0 && (
        <>
          <Form.Separator />
          <Form.Description title="Placeholders" text={`Values are remembered on this Mac for ${target.graphRef}.`} />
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
      {variantHeaders.length > 0 && (
        <Form.Description title="Variant headers" text={variantHeaders.map(({ name }) => name).join(", ")} />
      )}
      <Form.Description title="Headers" text="These override variant headers for this run." />
      {rows.fields}
    </Form>
  );
}
