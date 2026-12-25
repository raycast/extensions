import { CommandBrowser } from "./components/CommandBrowser";

export default function Command() {
  return <CommandBrowser categories={["FilterLines", "ExtractInfo"]} navigationTitle="Filter & Extract Lines" />;
}
