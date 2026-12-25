import { Action, ActionPanel, Detail, Icon, LocalStorage, environment, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { title } from "./downloads";
import { runInstall } from "./install-form";
import { Job } from "./installer";
import { escape } from "./stats";

const ACCEPTED = "accepted local mods";

function drawWarning(name: string, dark: boolean) {
  const [ink, muted, mark] = dark ? ["#FFFFFF", "#D2D2D5", "#393939"] : ["#15171C", "#60646C", "#FFFFFF"];
  const yellow = "#FFB340";
  const text = (y: number, value: string, color = muted, size = 15) =>
    `<text x="348" y="${y}" font-size="${size}" fill="${color}" text-anchor="middle">${value}</text>`;
  const short = name.length > 40 ? `${name.slice(0, 39)}…` : name;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="696" height="350" viewBox="0 0 696 350" font-family="Inter, -apple-system, 'Segoe UI', sans-serif">
    <path d="M348 65 372 108H324Z" fill="${yellow}" stroke="${yellow}" stroke-width="7" stroke-linejoin="round"/>
    <path d="M348 79v14" stroke="${mark}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="348" cy="102" r="3" fill="${mark}"/>
    <g font-weight="700">${text(152, "Before you install your own mods", ink, 25)}</g>
    ${text(188, `Nobody has checked <tspan font-weight="700">${escape(short)}</tspan> for you.`, ink)}
    ${text(220, "Mods can read your files and your logins,")}
    ${text(242, "and OneClient can't tell a safe one from a bad one.")}
    ${text(274, "Only install mods from people you trust.")}
  </svg>`;
}

function Warning({ name, onAccept }: { name: string; onAccept: () => void }) {
  const { pop } = useNavigation();
  const [seconds, setSeconds] = useState(5);
  const picture = drawWarning(name, environment.appearance === "dark");
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return (
    <Detail
      navigationTitle="Before You Install"
      markdown={`![](data:image/svg+xml;base64,${Buffer.from(picture).toString("base64")})`}
      actions={
        <ActionPanel>
          <Action
            title={seconds ? `I Understand (${seconds})` : "I Understand"}
            icon={Icon.Check}
            onAction={() => {
              if (seconds) return;
              onAccept();
              pop();
            }}
          />
        </ActionPanel>
      }
    />
  );
}

export function useInstall() {
  const { push } = useNavigation();
  return async (jobs: Job[]) => {
    const mod = jobs.find((j) => j.kind === "mod" || j.kind === "modpack");
    if (mod && !(await LocalStorage.getItem(ACCEPTED))) {
      const accepted = await new Promise<boolean>((resolve) =>
        push(<Warning name={title(mod.download)} onAccept={() => resolve(true)} />, () => resolve(false)),
      );
      if (!accepted) return undefined;
      await LocalStorage.setItem(ACCEPTED, true);
    }
    return runInstall(jobs);
  };
}
