import { Detail } from "@raycast/api";

export default function InvalidInput({ title, error }: { title: string; error: string }) {
  return <Detail markdown={`# ${title}\n\n${error}`} />;
}
