import { runSync } from "./services/sync";

export default async function Command() {
  await runSync();
}
