import { Action, ActionPanel, Form, Icon, Keyboard, open, showToast, Toast } from "@raycast/api";
import { Fragment, useMemo, useRef, useState } from "react";
import { operationNames, sendOperation, UnsupportedOperationError, type OperationHeader } from "./operation";
import { queryPlatformApi } from "./platform-api";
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

export type RunTarget = { endpoint: string; explorerUrl: string };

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

type RunFormValues = {
  endpoint: string;
  query: string;
  variables: string;
  operationName?: string;
  [key: `headerName-${number}` | `headerValue-${number}`]: string;
};

export function RunOperationForm({ target, savedOperation }: { target: RunTarget; savedOperation?: SavedOperation }) {
  const revision = savedOperation?.currentOperationRevision;
  const [query, setQuery] = useState(revision?.body ?? "");
  const names = useMemo(() => operationNames(query), [query]);
  const [headerCount, setHeaderCount] = useState(revision?.headers?.length || 1);
  const sending = useRef(false);

  async function run(values: RunFormValues) {
    if (sending.current) {
      return;
    }
    sending.current = true;
    try {
      const headers = Array.from({ length: headerCount }, (_, index) => ({
        name: values[`headerName-${index}`],
        value: values[`headerValue-${index}`],
      }));
      const toast = await showToast({ style: Toast.Style.Animated, title: "Running operation…" });
      try {
        const response = await sendOperation({ ...values, headers });
        await response.body?.cancel();
        toast.style = response.ok ? Toast.Style.Success : Toast.Style.Failure;
        toast.title = `HTTP ${response.status} ${response.statusText}`;
      } catch (error) {
        toast.style = Toast.Style.Failure;
        if (error instanceof UnsupportedOperationError) {
          toast.title = error.message;
          toast.primaryAction = { title: "Open in Studio", onAction: () => open(target.explorerUrl) };
        } else {
          toast.title = "Couldn't run operation";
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
          <Action
            title="Add Header"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => setHeaderCount((count) => count + 1)}
          />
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
      <Form.TextArea id="query" title="Operation" value={query} onChange={setQuery} autoFocus />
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
      <Form.TextArea id="variables" title="Variables" placeholder="{}" defaultValue={revision?.variables ?? ""} />
      <Form.Separator />
      <Form.Description title="Headers" text="Clear both fields to omit a header." />
      {Array.from({ length: headerCount }, (_, index) => (
        <Fragment key={index}>
          <Form.TextField
            id={`headerName-${index}`}
            title={`Header ${index + 1}`}
            placeholder="Name"
            defaultValue={revision?.headers?.[index]?.name ?? ""}
          />
          <Form.TextField
            id={`headerValue-${index}`}
            title="Value"
            defaultValue={revision?.headers?.[index]?.value ?? ""}
          />
        </Fragment>
      ))}
    </Form>
  );
}
