import { send, sendOrOpen } from "./agent";
import { reportProblem, reportStatus } from "./feedback";

export default async function Command() {
  try {
    const { mode } = await sendOrOpen();
    await reportStatus(await send({ mode: mode === "off" ? "calls" : "off" }));
  } catch (error) {
    await reportProblem(error);
  }
}
