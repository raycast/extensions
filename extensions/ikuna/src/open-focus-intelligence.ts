import { runControlCommand } from "./command";

export default async function OpenFocusIntelligence(): Promise<void> {
  await runControlCommand("dashboard", {
    title: "Open Focus Intelligence?",
    message: "Ikuna will open its Focus Intelligence dashboard.",
    primaryAction: "Open Dashboard",
  });
}
