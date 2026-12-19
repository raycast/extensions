import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import type { Route, Values } from "./types";
import { page } from "./client";
import { birdRequest, WorkspaceChangedError } from "./auth";
import { route } from "./catalog";

interface PageCursor {
  next?: string;
  workspaceId: string;
}

export interface ExpectedWorkspace {
  id: string;
  name?: string;
}

export class ExpectedWorkspaceMismatchError extends Error {
  readonly connectedWorkspaceId: string;
  readonly connectedWorkspaceName?: string;
  readonly expectedWorkspace: ExpectedWorkspace;

  constructor(expected: ExpectedWorkspace, connected: { id: string; name?: string }) {
    const target = expected.name ? `${expected.name} (${expected.id})` : expected.id;
    const current = connected.name ? `${connected.name} (${connected.id})` : connected.id;
    super(`This widget was showing ${target}, while Raycast is now connected to ${current}.`);
    this.expectedWorkspace = expected;
    this.connectedWorkspaceId = connected.id;
    this.connectedWorkspaceName = connected.name;
  }
}

export async function loadRows(
  name: string,
  path: Values,
  query: Values,
  cursor?: PageCursor,
  signal?: AbortSignal,
  expectedWorkspace?: ExpectedWorkspace,
) {
  let workspaceId = cursor?.workspaceId;
  if (!workspaceId) {
    const workspace = await birdRequest(route("workspace.get"), {
      reuseWorkspace: true,
      ...(signal ? { signal } : {}),
    });
    workspaceId = typeof workspace.id === "string" && workspace.id ? workspace.id : undefined;
    if (!workspaceId) throw new Error("Bird did not identify the workspace. Reconnect Bird.");
    if (expectedWorkspace && workspaceId !== expectedWorkspace.id) {
      throw new ExpectedWorkspaceMismatchError(expectedWorkspace, {
        id: workspaceId,
        name: typeof workspace.name === "string" && workspace.name ? workspace.name : undefined,
      });
    }
  }
  const result = page(
    await birdRequest(
      route(name),
      {
        path,
        query: { limit: 50, ...query, starting_after: cursor?.next },
        ...(signal ? { signal } : {}),
      },
      workspaceId,
    ),
  );
  if (result.has_more && result.next_cursor === cursor?.next)
    throw new Error("Bird returned a repeated page cursor. Refresh the list.");
  // A filtered SMS scan may return an empty page with a valid continuation.
  // Raycast's explicit cursor survives even when there is no last row.
  return {
    data: result.data.map((record) => ({ record, operationName: name, workspaceId })),
    hasMore: result.has_more,
    cursor: { next: result.next_cursor, workspaceId },
  };
}

export function useRows(
  operation: Route,
  path: Values = {},
  query: Values = {},
  expectedWorkspace?: ExpectedWorkspace,
) {
  const [generation, restart] = useState(0);
  const [resolvedWorkspace, setResolvedWorkspace] = useState<{ operationName: string; id: string }>();
  const abortable = useRef<AbortController | null>(null);
  const expectedWorkspaceId = expectedWorkspace?.id;
  const expectedWorkspaceName = expectedWorkspace?.name;
  const result = usePromise(
    ({
      name,
      pathJSON,
      queryJSON,
      expectedId,
      expectedName,
    }: {
      name: string;
      pathJSON: string;
      queryJSON: string;
      expectedId?: string;
      expectedName?: string;
      generation: number;
    }) =>
      async ({ cursor }: { cursor?: PageCursor }) => {
        const signal = abortable.current?.signal;
        const expected = expectedId ? { id: expectedId, ...(expectedName ? { name: expectedName } : {}) } : undefined;
        const pageResult = await loadRows(name, JSON.parse(pathJSON), JSON.parse(queryJSON), cursor, signal, expected);
        if (!signal?.aborted) {
          setResolvedWorkspace({ operationName: name, id: pageResult.cursor.workspaceId });
        }
        return pageResult;
      },
    [
      {
        name: operation.name,
        pathJSON: JSON.stringify(path),
        queryJSON: JSON.stringify(query),
        expectedId: expectedWorkspaceId,
        expectedName: expectedWorkspaceName,
        generation,
      },
    ],
    {
      abortable,
      onError: async (error) => {
        if (abortable.current?.signal.aborted || (error instanceof Error && error.name === "AbortError")) return;
        if (error instanceof WorkspaceChangedError) {
          setResolvedWorkspace(undefined);
          restart((value) => value + 1);
          return;
        }
        if (error instanceof ExpectedWorkspaceMismatchError) return;
        await showFailureToast(error, { title: "Could Not Load Results" });
      },
    },
  );
  const suppressedError =
    result.error instanceof WorkspaceChangedError || result.error instanceof ExpectedWorkspaceMismatchError;
  const matchingRows = suppressedError
    ? undefined
    : result.data?.filter((item) => item.operationName === operation.name);
  const hasStaleOperationRows = Boolean(result.data && matchingRows && matchingRows.length !== result.data.length);
  const resolvedForOperation =
    Boolean(matchingRows?.length) ||
    resolvedWorkspace?.operationName === operation.name ||
    (!hasStaleOperationRows && resolvedWorkspace === undefined && result.data !== undefined);
  return {
    ...result,
    workspaceId: suppressedError
      ? undefined
      : (matchingRows?.[0]?.workspaceId ??
        (resolvedWorkspace?.operationName === operation.name ? resolvedWorkspace.id : undefined)),
    // usePromise derives zero from empty scan pages; List needs a usable size.
    pagination:
      suppressedError || !resolvedForOperation
        ? undefined
        : result.pagination && { ...result.pagination, pageSize: 50 },
    data: matchingRows,
  };
}
