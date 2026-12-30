import { Action, ActionPanel, confirmAlert, Icon, List, showToast, Toast, useNavigation, Keyboard } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { asMcpError, titleFor } from "./command";
import { controlResultPresentation } from "./helper";
import { IkunaMcpClient, type ActivitySummaryResponse, type IkunaList, type IkunaSummary } from "./mcp";

export default function SwitchIkuna() {
  const [data, setData] = useState<IkunaList>();
  const [focusScore, setFocusScore] = useState<number>();
  const [error, setError] = useState<Error>();
  const [isLoading, setLoading] = useState(true);
  const { pop } = useNavigation();
  const clientRef = useRef<IkunaMcpClient | null>(null);

  const load = useCallback(async () => {
    setError(undefined);
    setLoading(true);

    if (clientRef.current) {
      const prevClient = clientRef.current;
      clientRef.current = null;
      void prevClient.close();
    }

    const client = new IkunaMcpClient();
    clientRef.current = client;

    try {
      const [ikunas, summary] = await Promise.allSettled([client.listIkunas(), client.activitySummary()]);
      if (clientRef.current !== client) return;

      if (ikunas.status === "rejected") throw ikunas.reason;
      setData(ikunas.value);
      if (summary.status === "fulfilled") setFocusScore(readFocusScore(summary.value));
    } catch (reason) {
      if (clientRef.current === client) {
        setError(asMcpError(reason));
      }
    } finally {
      if (clientRef.current === client) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (clientRef.current) {
        const client = clientRef.current;
        clientRef.current = null;
        void client.close();
      }
    };
  }, [load]);

  async function switchTo(ikuna: IkunaSummary) {
    const confirmed = await confirmAlert({
      title: `Switch to ${ikuna.name}?`,
      message: "Ikuna will apply this saved workspace and change your current context.",
      primaryAction: { title: "Switch Ikuna" },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Switching to ${ikuna.name}…` });
    const client = new IkunaMcpClient();
    try {
      const result = await client.control("start", ikuna.id);
      const presentation = controlResultPresentation(result, `Switched to ${ikuna.name}.`);
      toast.style = presentation.failure ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = presentation.title;
      toast.message = presentation.message;
      if (result.status !== "failed") {
        pop();
      }
    } catch (reason) {
      const mcpError = asMcpError(reason);
      toast.style = Toast.Style.Failure;
      toast.title = titleFor(mcpError);
      toast.message = mcpError.message;
    } finally {
      await client.close();
    }
  }

  async function editIkuna(ikuna: IkunaSummary) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${ikuna.name} in editor…` });
    const client = new IkunaMcpClient();
    try {
      const result = await client.control("edit", ikuna.id);
      const presentation = controlResultPresentation(result, `Opened ${ikuna.name} in editor.`);
      toast.style = presentation.failure ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = presentation.title;
      toast.message = presentation.message;
      if (result.status !== "failed") {
        pop();
      }
    } catch (reason) {
      const mcpError = asMcpError(reason);
      toast.style = Toast.Style.Failure;
      toast.title = titleFor(mcpError);
      toast.message = mcpError.message;
    } finally {
      await client.close();
    }
  }

  if (error) {
    const mcpError = asMcpError(error);
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={titleFor(mcpError)}
          description={mcpError.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => {
                  void load();
                }}
              />
              <Action.Open title="Open Ikuna" target="ikuna://" />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const score = focusScore === undefined ? undefined : `Focus Score ${Math.round(focusScore)}`;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search saved Ikunas…">
      {data?.ikunas && data.ikunas.length > 0 ? (
        <List.Section title="Saved Ikunas" subtitle={score}>
          {data.ikunas.map((ikuna) => (
            <List.Item
              key={ikuna.id}
              icon={ikuna.isActive ? Icon.CheckCircle : Icon.Circle}
              title={ikuna.name}
              subtitle={ikuna.isActive ? "Active" : ikuna.subtitle}
              accessories={ikuna.isActive ? [{ text: "Active" }] : []}
              actions={
                <ActionPanel>
                  <Action title="Switch Ikuna" icon={Icon.Play} onAction={() => void switchTo(ikuna)} />
                  <Action
                    title="Edit Ikuna"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={() => void editIkuna(ikuna)}
                  />
                  <Action.Open title="Open Ikuna App" target="ikuna://" />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : (
        <List.EmptyView
          icon={Icon.Tray}
          title="No saved Ikunas"
          description="Create and save an Ikuna in the Ikuna app first."
          actions={
            <ActionPanel>
              <Action.Open title="Open Ikuna" target="ikuna://" />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function readFocusScore(summary: ActivitySummaryResponse): number | undefined {
  const value = summary.summary?.focusScore;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
