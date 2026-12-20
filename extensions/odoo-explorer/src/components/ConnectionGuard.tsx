import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode, useCallback, useRef } from "react";
import { OdooClient } from "../lib/client";
import {
  invalidateConnectionVerification,
  isConnectionVerified,
  markConnectionVerified,
} from "../lib/connection-cache";
import { isAbortError } from "../lib/errors";
import { getActiveProfile } from "../lib/profiles";
import { raycastStore } from "../lib/raycast-storage";
import { createClientForProfile } from "../lib/runtime";
import { Profile } from "../lib/types";
import ErrorView from "./ErrorView";
import ProfileForm from "./ProfileForm";

export interface ConnectionContext {
  profile: Profile;
  client: OdooClient;
  reload: () => void;
}

type State =
  | { status: "no-profile" }
  | { status: "error"; profile: Profile; error: unknown }
  | { status: "ready"; profile: Profile; client: OdooClient };

export default function ConnectionGuard({ children }: { children: (context: ConnectionContext) => ReactNode }) {
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async (): Promise<State> => {
      const profile = await getActiveProfile(raycastStore);
      if (!profile) {
        return { status: "no-profile" };
      }
      const client = createClientForProfile(profile);
      if (isConnectionVerified(profile)) {
        return { status: "ready", profile, client };
      }
      try {
        await client.testConnection(abortable.current?.signal);
        markConnectionVerified(profile);
        return { status: "ready", profile, client };
      } catch (err) {
        if (isAbortError(err)) {
          throw err;
        }
        invalidateConnectionVerification(profile.id);
        return { status: "error", profile, error: err };
      }
    },
    [],
    {
      abortable,
      onError: () => undefined,
    },
  );

  const reload = useCallback(() => {
    void revalidate();
  }, [revalidate]);

  if (error && !isAbortError(error)) {
    return <ErrorView error={error} onRetry={reload} onProfilesChanged={reload} />;
  }

  if (isLoading || !data) {
    return <List isLoading searchBarPlaceholder="Connecting to Odoo..." />;
  }

  if (data.status === "no-profile") {
    return <ProfileForm closeOnSave={false} onSaved={reload} />;
  }

  if (data.status === "error") {
    return <ErrorView error={data.error} profile={data.profile} onRetry={reload} onProfilesChanged={reload} />;
  }

  return <>{children({ profile: data.profile, client: data.client, reload })}</>;
}
