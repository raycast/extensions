import { Action, ActionPanel, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { asMcpError, titleFor } from "./command";
import { controlResultPresentation } from "./helper";
import { IkunaMcpClient, type IkunaList, type IkunaSummary } from "./mcp";

export default function EditIkuna() {
  const [data, setData] = useState<IkunaList>();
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
      const ikunas = await client.listIkunas();
      if (clientRef.current !== client) return;
      setData(ikunas);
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

  async function openEditor(ikuna: IkunaSummary) {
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

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Ikunas to edit…">
      {data?.ikunas && data.ikunas.length > 0 ? (
        <List.Section title="Saved Ikunas">
          {data.ikunas.map((ikuna) => (
            <List.Item
              key={ikuna.id}
              icon={ikuna.isActive ? Icon.CheckCircle : Icon.Circle}
              title={ikuna.name}
              subtitle={ikuna.isActive ? "Active" : ikuna.subtitle}
              accessories={ikuna.isActive ? [{ text: "Active" }] : []}
              actions={
                <ActionPanel>
                  <Action title="Edit Ikuna" icon={Icon.Pencil} onAction={() => void openEditor(ikuna)} />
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
