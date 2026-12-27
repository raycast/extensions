import {
  Action,
  ActionPanel,
  environment,
  Icon,
  LaunchType,
  List,
  MenuBarExtra,
} from "@raycast/api";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { JumpseatAuthenticationError, startJumpseatCommand } from "./oauth";

// withAccessToken clears its promise on rejection. React can retry the suspended
// render before showing the error, starting discovery again on every render.
export function withJumpseatAuthorization(Command: ComponentType) {
  return function AuthorizedCommand() {
    const [state, setState] = useState<"loading" | "ready" | Error>("loading");
    const attempt = useRef<Promise<void> | null>(null);

    useEffect(() => {
      if (state !== "loading") return;
      let active = true;
      attempt.current ??= startJumpseatCommand();
      attempt.current.then(
        () => {
          if (active) setState("ready");
        },
        (error: unknown) => {
          if (active)
            setState(
              error instanceof JumpseatAuthenticationError
                ? error
                : new Error(
                    "Sign-in did not finish. Try again when you’re ready.",
                  ),
            );
        },
      );
      return () => {
        active = false;
      };
    }, [state]);

    function retry() {
      attempt.current = null;
      setState("loading");
    }

    if (state === "ready") return <Command />;
    if (environment.entryPointMode === "menu-bar") {
      if (state === "loading")
        return <MenuBarExtra isLoading tooltip="Next Jumpseat flight" />;
      if (environment.launchType === LaunchType.Background) return null;
      return (
        <MenuBarExtra icon={Icon.Lock} tooltip={state.message}>
          <MenuBarExtra.Item
            title="Try Again"
            icon={Icon.ArrowClockwise}
            onAction={retry}
          />
        </MenuBarExtra>
      );
    }
    if (state === "loading") return <List isLoading />;
    return (
      <List>
        <List.EmptyView
          icon={Icon.Lock}
          title="Could Not Sign In to Jumpseat"
          description={state.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={retry}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  };
}
