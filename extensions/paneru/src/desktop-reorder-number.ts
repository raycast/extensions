import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("desktop-reorder-number", props.arguments?.target);
}
