import { LaunchProps } from "@raycast/api";
import { call, read, Rituals, run } from "./bearing";

export default (props: LaunchProps<{ arguments: Arguments.FiveMinutes }>) =>
  run(
    "Couldn't start focus",
    async () => {
      const title = props.arguments.title || (await read<Rituals>("get_rituals")).one_thing?.title || "";
      return call("start_focus", { title, minutes: 5 });
    },
    true,
  );
