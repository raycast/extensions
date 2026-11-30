import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Action, ActionPanel, Detail, environment, Form, Icon, popToRoot, useNavigation } from "@raycast/api";
import { ReactNode, useRef, useState } from "react";
import type { ConnectionPreview, Session } from "./auth";
import { localOAuthConfigPath, oauthConfigError, oauthIsConfigured } from "./oauth-config";
import { personName, plainTextMarkdown } from "./presentation";
import { useWebexConnection } from "./use-webex-connection";
import { errorMessage } from "./webex";

const developerTokenGuide = "https://developer.webex.com/messaging/docs/getting-your-personal-access-token";

export function Connection({
  children,
  previewView,
  onAccountChange,
}: Readonly<{
  children?: (session: Session | undefined, preview: ConnectionPreview | undefined) => ReactNode;
  previewView?: "spaces" | "people";
  onAccountChange?: () => Promise<void>;
}>) {
  const connection = useWebexConnection(previewView, onAccountChange);
  const { session, preview, error, isLoading } = connection;
  if (children && (session || isLoading)) return <>{children(session, preview)}</>;

  const isDeveloperSession = session?.mode === "developer";
  const email = session?.person.emails?.[0];
  const description = session ? "" : connectionPrompt();
  const heading = session ? "Connected to Webex" : "Webex Connection";
  const status = error ?? oauthConfigError ?? description;
  const markdown = isLoading ? "" : [`# ${heading}`, status && plainTextMarkdown(status)].filter(Boolean).join("\n\n");

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        session && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Account" text={personName(session.person)} />
            {email && <Detail.Metadata.Label title="Email" text={email} />}
            <Detail.Metadata.Label title="Sign-in Method" text={isDeveloperSession ? "Developer Token" : "Webex"} />
          </Detail.Metadata>
        )
      }
      actions={
        !isLoading && (
          <ActionPanel>
            {oauthIsConfigured && (!session || isDeveloperSession) && (
              <Action title="Sign in with Webex" icon={Icon.PersonCircle} onAction={connection.signIn} />
            )}
            {session?.mode === "oauth" && <Action title="Sign out" icon={Icon.Logout} onAction={connection.signOut} />}
            {environment.isDevelopment && session?.mode !== "oauth" && (
              <Action.Push
                title={isDeveloperSession ? "Replace Developer Token" : "Use Developer Token"}
                icon={Icon.Key}
                target={<DeveloperTokenForm onSave={connection.applySession} />}
              />
            )}
            <Action.Push title="Privacy Policy" icon={Icon.Shield} target={<PrivacyPolicy />} />
            {environment.isDevelopment && (isDeveloperSession || error) && (
              <Action title="Remove Developer Token" icon={Icon.Trash} onAction={connection.removeToken} />
            )}
            {localOAuthConfigPath && (
              <Action.CopyToClipboard title="Copy Local OAuth Settings Path" content={localOAuthConfigPath} />
            )}
            <Action title="Reload Connection" icon={Icon.ArrowClockwise} onAction={connection.reload} />
          </ActionPanel>
        )
      }
    />
  );
}

function PrivacyPolicy() {
  const markdown = readFileSync(join(environment.assetsPath, "privacy-policy.md"), "utf8");
  return <Detail navigationTitle="Privacy Policy" markdown={markdown} />;
}

function connectionPrompt(): string {
  if (oauthIsConfigured) return "Sign in to connect your Webex account.";
  if (environment.isDevelopment) return "Set up Webex sign-in or connect with a developer token for local testing.";
  return "Webex sign-in has not been configured for this build.";
}

export function ManageConnectionAction() {
  return (
    <Action.Push title="Manage Webex Connection" icon={Icon.Cog} target={<Connection onAccountChange={popToRoot} />} />
  );
}

function DeveloperTokenForm({ onSave }: Readonly<{ onSave: (session: Session) => Promise<void> }>) {
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);

  async function submit({ token }: { token: string }) {
    if (busy.current) return;
    busy.current = true;
    setIsLoading(true);
    setError(undefined);
    let session: Session;
    try {
      const { saveDeveloperToken } = await import("./auth");
      session = await saveDeveloperToken(token);
    } catch (error) {
      setError(errorMessage(error));
      return;
    } finally {
      setIsLoading(false);
      busy.current = false;
    }
    pop();
    await onSave(session);
  }

  return (
    <Form
      navigationTitle="Webex Developer Token"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Token" icon={Icon.Key} onSubmit={submit} />
          <Action.OpenInBrowser title="Get Developer Token" url={developerTokenGuide} />
        </ActionPanel>
      }
    >
      <Form.Description text="For local testing. Webex developer tokens expire after 12 hours." />
      <Form.PasswordField
        id="token"
        title="Personal Access Token"
        placeholder="Paste your Webex developer token"
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}
