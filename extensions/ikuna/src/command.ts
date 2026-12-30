import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { titleFor } from "./errors";
import { controlResultPresentation } from "./helper";
import { IkunaMcpClient, IkunaMcpError, type IkunaControlAction } from "./mcp";

export { titleFor };

export async function runControlCommand(
  action: IkunaControlAction,
  confirmation: { title: string; message: string; primaryAction: string },
): Promise<void> {
  const confirmed = await confirmAlert({
    title: confirmation.title,
    message: confirmation.message,
    primaryAction: { title: confirmation.primaryAction, style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;

  const toast = await showToast({ style: Toast.Style.Animated, title: "Contacting Ikuna…" });
  const client = new IkunaMcpClient();
  try {
    const result = await client.control(action);
    const presentation = controlResultPresentation(result);
    toast.style = presentation.failure ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = presentation.title;
    toast.message = presentation.message;
  } catch (error) {
    const mcpError = asMcpError(error);
    toast.style = Toast.Style.Failure;
    toast.title = titleFor(mcpError);
    toast.message = mcpError.message;
  } finally {
    await client.close();
  }
}

export function asMcpError(error: unknown): IkunaMcpError {
  return error instanceof IkunaMcpError
    ? error
    : new IkunaMcpError(error instanceof Error ? error.message : "An unknown Ikuna error occurred.");
}
