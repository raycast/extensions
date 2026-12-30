import { showHUD } from "@raycast/api";
import { asMcpError } from "./command";
import { controlResultPresentation } from "./helper";
import { IkunaMcpClient } from "./mcp";

export default async function OpenLastIkuna(): Promise<void> {
  const client = new IkunaMcpClient();
  try {
    const result = await client.restoreLast();
    const presentation = controlResultPresentation(result, "Restored previous Ikuna.");
    if (result.status === "failed") {
      await showHUD(`⚠️ ${presentation.message || presentation.title}`);
      return;
    }
    await showHUD(presentation.title);
  } catch (error) {
    const mcpError = asMcpError(error);
    await showHUD(`⚠️ ${mcpError.message}`);
  } finally {
    await client.close();
  }
}
