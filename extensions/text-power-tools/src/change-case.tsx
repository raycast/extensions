import { CommandBrowser } from "./components/CommandBrowser";

export default function Command() {
  return (
    <CommandBrowser
      categories={["ChangeLetters", "SeparateWords", "Trim", "Pad", "FormatContentAsTable", "Join", "Selection"]}
    />
  );
}
