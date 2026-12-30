import { runControlCommand } from "./command";

export default async function ExitIkuna(): Promise<void> {
  await runControlCommand("stop", {
    title: "Exit active Ikuna?",
    message: "This exits the active Ikuna.",
    primaryAction: "Exit Ikuna",
  });
}
