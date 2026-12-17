import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("window-focus-unmanaged", props.arguments?.target);
}
