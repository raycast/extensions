import { openPromethee } from "./lib/open-promethee";

export default async function Command(props: { arguments?: { taskTitle?: string } }) {
  await openPromethee(props.arguments?.taskTitle);
}
