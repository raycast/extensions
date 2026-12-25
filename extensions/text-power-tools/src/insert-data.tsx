import { CommandBrowser } from "./components/CommandBrowser";

export default function Command() {
  return (
    <CommandBrowser
      categories={["InsertFacts", "InsertNumbers", "InsertLineNumbers", "InsertSeries"]}
      navigationTitle="Insert Numbers, Dates & Sequences"
    />
  );
}
