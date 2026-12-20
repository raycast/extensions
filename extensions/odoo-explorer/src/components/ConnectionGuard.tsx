import { List } from "@raycast/api";
import { ReactNode, useCallback, useEffect, useState } from "react";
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
  | { status: "loading" }
  | { status: "no-profile" }
  | { status: "error"; profile: Profile; error: unknown }
  | { status: "ready"; profile: Profile; client: OdooClient };

export default function ConnectionGuard({ children }: { children: (context: ConnectionContext) => ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | undefined;

    const initialize = async () => {
      setState({ status: "loading" });
      const profile = await getActiveProfile(raycastStore);
      if (cancelled) {
        return;
      }
      if (!profile) {
        setState({ status: "no-profile" });
        return;
      }
      const client = createClientForProfile(profile);
      if (isConnectionVerified(profile)) {
        setState({ status: "ready", profile, client });
        return;
      }
      controller = new AbortController();
      try {
        await client.testConnection(controller.signal);
        markConnectionVerified(profile);
        if (!cancelled) {
          setState({ status: "ready", profile, client });
        }
      } catch (error) {
        if (cancelled || isAbortError(error)) {
          return;
        }
        invalidateConnectionVerification(profile.id);
        setState({ status: "error", profile, error });
      }
    };

    initialize();
    return () => {
      cancelled = true;
      controller?.abort();
    };
  }, [attempt]);

  if (state.status === "loading") {
    return <List isLoading searchBarPlaceholder="Connecting to Odoo..." />;
  }

  if (state.status === "no-profile") {
    return <ProfileForm closeOnSave={false} onSaved={reload} />;
  }

  if (state.status === "error") {
    return <ErrorView error={state.error} profile={state.profile} onRetry={reload} onProfilesChanged={reload} />;
  }

  return <>{children({ profile: state.profile, client: state.client, reload })}</>;
}
