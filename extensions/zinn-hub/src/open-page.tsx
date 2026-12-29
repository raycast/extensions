import { Icon, List } from "@raycast/api";
import { OpenActions } from "./shared";
import { SITE } from "./zinnhub";

const PAGES: { title: string; subtitle?: string; path: string; icon: Icon }[] = [
  { title: "Dashboard", subtitle: "Sign-in needed", path: "/dashboard/", icon: Icon.AppWindow },
  { title: "Messages", subtitle: "Sign-in needed", path: "/account/messages/", icon: Icon.Envelope },
  { title: "Orders", subtitle: "Sign-in needed", path: "/dashboard/orders/", icon: Icon.Receipt },
  { title: "Launch Your Product", path: "/launches/submit/", icon: Icon.Rocket },
  { title: "Post a Job", path: "/jobs/post/", icon: Icon.PlusCircle },
  { title: "Projects", path: "/projects/", icon: Icon.Hammer },
  { title: "Domains", path: "/domains/", icon: Icon.Globe },
  { title: "AI Connector", subtitle: "Use Zinn Hub from your AI app", path: "/mcp/docs/", icon: Icon.Plug },
  { title: "Contact", path: "/contact-us/", icon: Icon.SpeechBubble },
];

export default function Command() {
  return (
    <List searchBarPlaceholder="Search pages">
      {PAGES.map((p) => (
        <List.Item
          key={p.path}
          icon={p.icon}
          title={p.title}
          subtitle={p.subtitle}
          actions={<OpenActions url={SITE + p.path} />}
        />
      ))}
    </List>
  );
}
