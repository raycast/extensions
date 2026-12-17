import { runControl } from "./lib/paneru";
export default async function Command(props: {
  arguments: { target?: string };
}) {
  await runControl("desktop-send-east", props.arguments?.target);
}
