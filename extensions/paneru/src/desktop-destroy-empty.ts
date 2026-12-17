import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("desktop-destroy-empty", props.arguments?.target);
}
