import { CommandBrowser } from "./components/CommandBrowser";
import { JOIN_SPLIT_COMMANDS } from "./lib/registry/joinSplit";

const COMMAND_SECTIONS = [
  {
    key: "JoinSplit",
    title: "Join & Split",
    commands: JOIN_SPLIT_COMMANDS.filter((c) => c.category === "JoinSplit"),
  },
];

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} />;
}
