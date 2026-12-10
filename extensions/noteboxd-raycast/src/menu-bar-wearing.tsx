import { Icon, MenuBarExtra, open } from '@raycast/api';
import { useEffect, useState } from 'react';
import { type WearingResponse, getWearingToday, logWearing } from './lib/api';
import { authorizeNoteboxd, getApiBaseUrl } from './lib/auth';

export default function MenuBarWearingCommand() {
  const [wearing, setWearing] = useState<WearingResponse | null>(null);
  const [signedIn, setSignedIn] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState(true);

  async function refresh() {
    setIsLoading(true);
    try {
      await authorizeNoteboxd(false);
      const res = await getWearingToday(false);
      setWearing(res);
      setSignedIn(true);
    } catch {
      setSignedIn(false);
      setWearing(null);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const todayFirst = wearing?.today[0];
  const title = todayFirst ? todayFirst.fragrance.name : 'Noteboxd';
  const baseUrl = getApiBaseUrl();

  return (
    <MenuBarExtra icon={Icon.Droplets} title={title} isLoading={isLoading} tooltip="Noteboxd Wearing Today">
      {!signedIn ? (
        <MenuBarExtra.Item
          title="Connect Noteboxd Account"
          icon={Icon.Key}
          onAction={() => void authorizeNoteboxd(true).then(() => refresh())}
        />
      ) : (
        <>
          <MenuBarExtra.Section title="Wearing Today">
            {wearing?.today.length ? (
              wearing.today.map((entry) => (
                <MenuBarExtra.Item
                  key={entry.id}
                  title={`${entry.fragrance.brand.name} · ${entry.fragrance.name}`}
                  icon={Icon.CheckCircle}
                  onAction={() => void open(`${baseUrl}/fragrances/${entry.fragrance.slug}`)}
                />
              ))
            ) : (
              <MenuBarExtra.Item title="No scent logged yet today" icon={Icon.Circle} />
            )}
          </MenuBarExtra.Section>

          <MenuBarExtra.Section title="Quick Log from Cabinet">
            {(wearing?.cabinetPicks ?? []).slice(0, 6).map((pick) => (
              <MenuBarExtra.Item
                key={pick.id}
                title={`Wear ${pick.brand.name} · ${pick.name}`}
                onAction={() =>
                  void logWearing({ fragranceId: pick.id }).then(() => refresh())
                }
              />
            ))}
          </MenuBarExtra.Section>

          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title="Open Noteboxd"
              icon={Icon.Globe}
              onAction={() => void open(baseUrl)}
            />
          </MenuBarExtra.Section>
        </>
      )}
    </MenuBarExtra>
  );
}
