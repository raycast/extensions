import { disconnect } from "./lib/connection";

export default async function Disconnect() {
  await disconnect();
}
