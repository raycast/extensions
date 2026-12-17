import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("window-virtualmove-west", props.arguments?.target);
}
