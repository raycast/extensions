import { sendToTellie } from "./tellie";

export default async function Command() {
  await sendToTellie("tellie://dismiss", "Notch cleared");
}
