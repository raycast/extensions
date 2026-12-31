import { Action, ActionPanel, Detail, Icon, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import type { ComponentType } from "react";
import { baseUrl, BirdError, request } from "./client";
import type { Route, Values } from "./types";
import { route } from "./catalog";
import { authorizeBird, client } from "./oauth";

export function accessKey(): string | undefined {
  const value = getPreferenceValues<Preferences>().api_key?.trim();
  if (!value) return undefined;
  if (!value.startsWith("bk_"))
    throw new Error(
      "Enter a Bird access key starting with bk_. OAuth access tokens cannot be used as saved access keys.",
    );
  baseUrl(value);
  return value;
}

export function withBird<P extends object = Record<string, never>>(Component: ComponentType<P>): ComponentType<P> {
  let key: string | undefined;
  let failure: string | undefined;
  try {
    key = accessKey();
  } catch (error) {
    failure = error instanceof Error ? error.message : "Check your access key.";
  }
  const Authorized = withAccessToken({
    client,
    personalAccessToken: key,
    authorize: () => token(),
  })(Component);
  return function BirdConnection(props: P) {
    if (failure) {
      return (
        <Detail
          markdown={failure}
          actions={
            <ActionPanel>
              <Action title="Add Access Key" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser title="Open Bird" icon={Icon.Globe} url="https://bird.com/dashboard" />
            </ActionPanel>
          }
        />
      );
    }
    return <Authorized {...props} />;
  };
}

async function token(rejected?: string, callerSignal?: AbortSignal): Promise<string> {
  return accessKey() ?? authorizeBird(rejected, false, callerSignal ? { callerSignal } : {});
}

export class WorkspaceChangedError extends Error {
  constructor() {
    super("The connected workspace changed. Reopen this command in the intended workspace.");
  }
}

// Bird credentials belong to a single workspace. Reuse verified workspace
// metadata across GET reads while still checking mutations live on the wire.
let cachedWorkspace: { credential: string; data: Values } | undefined;

export function resetWorkspaceCache() {
  cachedWorkspace = undefined;
}

export async function birdRequest(
  operation: Route,
  options: Parameters<typeof request>[2] & { reuseWorkspace?: boolean } = {},
  expectedWorkspaceId?: string,
  beforeRequest?: (credentialKind: "key" | "oauth") => Promise<void>,
) {
  const wireSignal = () =>
    options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(30_000)]) : undefined;
  async function perform(credential: string) {
    options.signal?.throwIfAborted();
    if (expectedWorkspaceId !== undefined) {
      // Check with the exact credential used for this attempt. Reauthorization
      // can choose another workspace, whose idempotency keys are independent.
      let workspace: Values;
      if (operation.method === "GET" && cachedWorkspace?.credential === credential) {
        workspace = cachedWorkspace.data;
      } else {
        workspace = await request(credential, route("workspace.get"), {
          signal: wireSignal(),
        });
        if (typeof workspace.id === "string" && workspace.id !== "") {
          cachedWorkspace = { credential, data: workspace };
        }
      }
      if (workspace.id !== expectedWorkspaceId) throw new WorkspaceChangedError();
    }
    if (
      options.reuseWorkspace &&
      operation.name === "workspace.get" &&
      expectedWorkspaceId === undefined &&
      !beforeRequest &&
      cachedWorkspace?.credential === credential
    ) {
      return cachedWorkspace.data;
    }
    await beforeRequest?.(credential.startsWith("bk_") ? "key" : "oauth");
    const result = await request(credential, operation, {
      ...options,
      signal: wireSignal(),
    });
    if (operation.name === "workspace.get" && typeof result.id === "string" && result.id !== "") {
      cachedWorkspace = { credential, data: result };
    }
    return result;
  }
  const credential = await token(undefined, options.signal);
  try {
    return await perform(credential);
  } catch (error) {
    const aborted = Boolean(options.signal?.aborted) || (error instanceof Error && error.name === "AbortError");
    if (!aborted && cachedWorkspace?.credential === credential) cachedWorkspace = undefined;
    if (!(error instanceof BirdError) || !error.authenticationRefused || accessKey()) throw error;
    options.signal?.throwIfAborted();
    // Retry only an explicit authentication refusal. Mutation retries retain
    // their original idempotency key; network failures are never replayed here.
    return perform(await token(credential, options.signal));
  }
}
