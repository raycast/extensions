import { LaunchProps } from "@raycast/api";
import { runShotbolt } from "./shotbolt";

export default async function Command({
  arguments: { question },
}: LaunchProps<{ arguments: Arguments.AskShotbolt }>) {
  const q = question?.trim();
  await runShotbolt("ask", q ? { q } : undefined);
}
