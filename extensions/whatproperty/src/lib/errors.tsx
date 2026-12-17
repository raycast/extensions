import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { ORIGIN, ToolError } from "./api";
import { SignedOutError, signOut } from "./auth";

const TRIAL_URL = `${ORIGIN}/pricing`;

function errorWords(error: Error): { title: string; body: string; upgradeUrl: string | null } {
  if (error instanceof ToolError && error.planRequired) {
    return {
      title: "This needs a What Property plan",
      body: error.message,
      upgradeUrl: error.upgradeUrl ?? TRIAL_URL,
    };
  }
  if (error instanceof SignedOutError) {
    return { title: "Sign in to What Property", body: error.message, upgradeUrl: null };
  }
  return { title: "Something went wrong", body: error.message, upgradeUrl: null };
}

function ErrorActions({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const { upgradeUrl } = errorWords(error);
  return (
    <ActionPanel>
      {upgradeUrl ? <Action.OpenInBrowser title="Start Free Trial" url={upgradeUrl} /> : null}
      {onRetry ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} /> : null}
      {error instanceof SignedOutError ? (
        <Action title="Sign in Again" icon={Icon.Person} onAction={() => signOut().then(onRetry)} />
      ) : null}
    </ActionPanel>
  );
}

export function ErrorDetail({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const { title, body } = errorWords(error);
  return <Detail markdown={`# ${title}\n\n${body}`} actions={<ErrorActions error={error} onRetry={onRetry} />} />;
}

export function ErrorEmptyView({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const { title, body } = errorWords(error);
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={body}
      actions={<ErrorActions error={error} onRetry={onRetry} />}
    />
  );
}
