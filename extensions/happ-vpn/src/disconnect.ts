import { runConnectionCommand } from "./lib/commands";

export default async function Command(): Promise<void> {
  await runConnectionCommand("disconnect");
}
