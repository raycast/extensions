import { showHUD } from "@raycast/api";
import { send, close } from "./tv";
export async function quick(key: string, title: string) {
  try {
    await send(key);
    await showHUD("TV · " + title);
  } catch (error) {
    await showHUD((error as Error).message);
  } finally {
    close();
  }
}
