import { Action, ActionPanel, Detail, Icon } from "@raycast/api";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

export function AuthenticationRequired({ errorMessage, onRetry }: { errorMessage: string; onRetry: () => void }) {
  return (
    <Detail
      actions={
        <ActionPanel>
          <Action icon={Icon.ArrowClockwise} key="reload-view" onAction={onRetry} title="Reload" />
          {errorMessage ? (
            <Action.CopyToClipboard
              content={errorMessage}
              icon={Icon.Clipboard}
              key="copy-error"
              title="Copy Error Details"
            />
          ) : null}
        </ActionPanel>
      }
      markdown={`
<p align="center">
<br>
<img src="1password-icon.png" width="64" alt="1Password">
<h1 align="center">Authentication Required</h1>
<br>
<p align="center">${
        errorMessage ? escapeHtml(errorMessage) : "Please authenticate using the requested method to proceed."
      }</p>
<br>
<h3 align="center">Reload <code>↵</code></h3>
</p>
`}
    />
  );
}
