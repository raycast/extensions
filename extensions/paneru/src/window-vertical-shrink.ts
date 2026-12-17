import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("window-vertical-shrink", props.arguments?.target);
}
