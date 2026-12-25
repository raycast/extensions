import { CommandBrowser } from "./components/CommandBrowser";

export default function Command() {
  return <CommandBrowser categories={["TextSlot", "Paste"]} navigationTitle="Text Slots & Spread Paste" />;
}
