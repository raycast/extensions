import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("window-virtualfocus-south", props.arguments?.target);
}
