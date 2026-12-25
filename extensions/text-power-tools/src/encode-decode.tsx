import { CommandBrowser } from "./components/CommandBrowser";

export default function Command() {
  return (
    <CommandBrowser
      categories={["Encoder", "Converter", "IncreaseDecrease"]}
      navigationTitle="Encode, Decode & Convert"
    />
  );
}
