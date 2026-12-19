import { Clipboard, environment, Icon, LaunchType, MenuBarExtra, Keyboard, showHUD } from "@raycast/api";
import fs from "fs";
import path from "path";
import { useEffect, useState } from "react";
import { CAROLS, playCarol, stopCarols } from "./lib/carols";
import { addSnowman, isRunning, PATTERNS, readSettings, Settings, start, STYLES, trigger, update } from "./lib/overlay";
import { countdowns, jokeOfTheDay } from "./lib/xmas";

const on = (b: boolean) => (b ? Icon.CheckCircle : Icon.Circle);
const pick = (b: boolean) => (b ? Icon.Checkmark : undefined);

type Wish = { who: string; text: string };
const WISHES: Wish[] = JSON.parse(fs.readFileSync(path.join(environment.assetsPath, "wishes.json"), "utf8"));
async function makeWish(who?: string) {
  const pool = WISHES.filter((w) => !who || w.who === who);
  const w = pool[Math.floor(Math.random() * pool.length)];
  await Clipboard.copy(`🎄 ${w.text}\nMerry Christmas!`);
  await showHUD(`🌠 ${w.text}  (copied)`);
}

export default function Command() {
  const [s, setS] = useState<Settings>(readSettings());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      // Background refresh every minute: bring the effects back after a restart or crash.
      const settings = readSettings();
      if (settings.enabled && !(await isRunning())) await start();
      setLoading(false);
    })();
  }, []);

  const cd = countdowns();
  const title = cd.isXmas ? "Merry Christmas!" : `${cd.toXmas}d`;
  if (environment.launchType === LaunchType.Background)
    return <MenuBarExtra isLoading={loading} icon={Icon.Snowflake} title={title} />;

  const set = async (patch: Parameters<typeof update>[0]) => setS(await update(patch));

  return (
    <MenuBarExtra isLoading={loading} icon={Icon.Snowflake} title={title} tooltip="Snowpin: Christmas on your desktop">
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          icon={s.enabled ? Icon.Snowflake : Icon.Pause}
          title={s.enabled ? "Snowpin is on" : "Snowpin is off"}
          subtitle={s.enabled ? "Click to turn off" : "Click to turn on"}
          shortcut={Keyboard.Shortcut.Common.Save}
          onAction={() => set((c) => ({ enabled: !c.enabled }))}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Quick switches">
        <MenuBarExtra.Item icon={on(s.snow)} title="Falling snow" onAction={() => set((c) => ({ snow: !c.snow }))} />
        <MenuBarExtra.Item
          icon={on(s.lights)}
          title="Christmas lights (top)"
          onAction={() => set((c) => ({ lights: !c.lights }))}
        />
        <MenuBarExtra.Item
          icon={on(s.pile)}
          title="Snow pile (bottom)"
          onAction={() => set((c) => ({ pile: !c.pile }))}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Effects">
        <MenuBarExtra.Submenu icon={Icon.Snowflake} title="Snow">
          <MenuBarExtra.Item icon={on(s.snow)} title="Falling snow" onAction={() => set((c) => ({ snow: !c.snow }))} />
          <MenuBarExtra.Section title="Style">
            {STYLES.map(([v, l]) => (
              <MenuBarExtra.Item
                key={v}
                icon={pick(s.style === v)}
                title={l}
                onAction={() => set({ style: v, snow: true })}
              />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section title="Intensity">
            {[
              ["light", "Light"],
              ["normal", "Normal"],
              ["heavy", "Heavy"],
            ].map(([v, l]) => (
              <MenuBarExtra.Item
                key={v}
                icon={pick(s.intensity === v)}
                title={l}
                onAction={() => set({ intensity: v })}
              />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section title="Speed">
            {[
              ["slow", "Slow"],
              ["normal", "Normal"],
              ["fast", "Fast"],
            ].map(([v, l]) => (
              <MenuBarExtra.Item key={v} icon={pick(s.speed === v)} title={l} onAction={() => set({ speed: v })} />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section title="Flake size">
            {[
              ["small", "Small"],
              ["normal", "Normal"],
              ["large", "Large"],
            ].map(([v, l]) => (
              <MenuBarExtra.Item key={v} icon={pick(s.size === v)} title={l} onAction={() => set({ size: v })} />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              icon={on(s.pile)}
              title="Snow piles on the Dock"
              onAction={() => set((c) => ({ pile: !c.pile }))}
            />
            <MenuBarExtra.Item
              icon={on(s.vignette)}
              title="Frosty screen edges"
              onAction={() => set((c) => ({ vignette: !c.vignette }))}
            />
            <MenuBarExtra.Item icon={Icon.Eraser} title="Clear the snow pile" onAction={() => trigger("clear")} />
          </MenuBarExtra.Section>
        </MenuBarExtra.Submenu>

        <MenuBarExtra.Submenu icon={Icon.LightBulb} title="Christmas lights">
          <MenuBarExtra.Item
            icon={on(s.lights)}
            title="Lights under the menu bar"
            onAction={() => set((c) => ({ lights: !c.lights }))}
          />
          <MenuBarExtra.Section title="Pattern">
            {PATTERNS.map(([v, l]) => (
              <MenuBarExtra.Item
                key={v}
                icon={pick(s.pattern === v)}
                title={l}
                onAction={() => set({ pattern: v, lights: true })}
              />
            ))}
          </MenuBarExtra.Section>
        </MenuBarExtra.Submenu>

        <MenuBarExtra.Submenu icon={Icon.Gift} title="Santa">
          <MenuBarExtra.Item icon={Icon.Airplane} title="Call Santa now" onAction={() => trigger("santa")} />
          <MenuBarExtra.Item
            icon={on(s.santa)}
            title="Flies by on his own"
            onAction={() => set((c) => ({ santa: !c.santa }))}
          />
          <MenuBarExtra.Section title="How often">
            {[
              ["rare", "Rarely"],
              ["normal", "Sometimes"],
              ["often", "Often"],
            ].map(([v, l]) => (
              <MenuBarExtra.Item
                key={v}
                icon={pick(s.santaFreq === v)}
                title={l}
                onAction={() => set({ santaFreq: v, santa: true })}
              />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item title="Tip: click the sleigh to drop a gift, then click the gift" />
          </MenuBarExtra.Section>
        </MenuBarExtra.Submenu>

        <MenuBarExtra.Submenu icon={Icon.Person} title="Snowmen">
          <MenuBarExtra.Item icon={Icon.Plus} title="Build a snowman" onAction={() => set(addSnowman)} />
          <MenuBarExtra.Item
            icon={Icon.Trash}
            title={`Remove all (${s.snowmen.length})`}
            onAction={() => set({ snowmen: [] })}
          />
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Magic">
        <MenuBarExtra.Item
          icon={Icon.Stars}
          title="Fireworks"
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={() => trigger("fireworks")}
        />
        <MenuBarExtra.Item icon={Icon.Gift} title="Confetti" onAction={() => trigger("confetti")} />
        <MenuBarExtra.Item icon={Icon.Wand} title="Surprise me" onAction={() => trigger("surprise")} />
        <MenuBarExtra.Submenu icon={Icon.Music} title="Play a carol">
          {Object.entries(CAROLS).map(([k, c]) => (
            <MenuBarExtra.Item key={k} title={c.title} onAction={() => playCarol(k)} />
          ))}
          <MenuBarExtra.Item title="Stop" icon={Icon.Stop} onAction={() => stopCarols()} />
        </MenuBarExtra.Submenu>
        <MenuBarExtra.Submenu icon={Icon.Star} title="Make a wish">
          <MenuBarExtra.Item title="For anyone" onAction={() => makeWish()} />
          {[...new Set(WISHES.map((w) => w.who))].map((who) => (
            <MenuBarExtra.Item key={who} title={`For ${who.toLowerCase()}`} onAction={() => makeWish(who)} />
          ))}
        </MenuBarExtra.Submenu>
        <MenuBarExtra.Item
          icon={on(s.newYear)}
          title="Fireworks at New Year midnight"
          onAction={() => set((c) => ({ newYear: !c.newYear }))}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Countdown">
        <MenuBarExtra.Item
          title={cd.isXmas ? "🎄 It's Christmas Day!" : `🎄 ${cd.toXmas} day${cd.toXmas === 1 ? "" : "s"} to Christmas`}
        />
        <MenuBarExtra.Item title={`🎆 ${cd.toNy} day${cd.toNy === 1 ? "" : "s"} to New Year`} />
        <MenuBarExtra.Item title={`🎁 ${jokeOfTheDay()}`} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
